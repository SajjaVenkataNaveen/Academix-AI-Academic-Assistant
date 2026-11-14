import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma.service';
import { demoAccounts, DemoSeedError, seedDemoAccounts } from './seed';

async function main() {
  const accounts = demoAccounts();
  // Exercise real HTTP controllers, guards, JWTs, and PostgreSQL on a temporary port.
  const app = await NestFactory.create(AppModule, { logger: false });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  try {
    await app.listen(0, '127.0.0.1');
    const baseUrl = await app.getUrl();
    const prisma = app.get(PrismaService);
    const jwt = app.get(JwtService);
    const request = (path: string, token?: string, body?: unknown) => fetch(`${baseUrl}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(15000),
    });
    const snapshot = () => prisma.user.findMany({
      where: { email: { in: accounts.map((account) => account.email) } }, orderBy: { email: 'asc' },
    });
    const before = await snapshot();
    assert.equal(before.length, 2, 'Both demo users must exist');
    for (const account of accounts) {
      const user = before.find((candidate) => candidate.email === account.email)!;
      assert.equal(user.name, account.name);
      assert.equal(user.role, account.role);
      assert.match(user.password, /^\$2[aby]\$10\$/);
      assert.notEqual(user.password, account.password);
      assert.equal(await bcrypt.compare(account.password, user.password), true);
    }
    console.log('PASS: Both database users have the expected names, roles, and bcrypt cost-10 password hashes.');

    await seedDemoAccounts(prisma);
    assert.deepEqual(await snapshot(), before);
    console.log('PASS: Seed rerun preserves user IDs, passwords, timestamps, and account count.');

    await assert.rejects(seedDemoAccounts(prisma, {
      ...process.env, DEMO_ADMIN_PASSWORD: randomBytes(24).toString('base64url'),
    }), DemoSeedError);
    await assert.rejects(seedDemoAccounts(prisma, {
      ...process.env, DEMO_FACULTY_EMAIL: accounts[1].email, DEMO_ADMIN_EMAIL: accounts[0].email,
    }), DemoSeedError);
    await assert.rejects(seedDemoAccounts(prisma, {
      ...process.env, DEMO_ADMIN_EMAIL: accounts[0].email,
    }), DemoSeedError);
    await assert.rejects(seedDemoAccounts(prisma, {
      ...process.env, DEMO_ADMIN_PASSWORD: '',
    }), DemoSeedError);
    assert.deepEqual(await snapshot(), before);
    console.log('PASS: Password mismatch, role conflict, duplicate email, and missing password fail without modifying demo users.');

    const tokens = new Map<string, string>();
    for (const account of accounts) {
      const response = await request('/auth/login', undefined, { email: account.email, password: account.password });
      assert.equal(response.status, 201, `${account.role} login`);
      const result = await response.json() as { access_token: string; user: { id: string; role: string; password?: string } };
      assert.equal(result.user.role, account.role);
      assert.equal(result.user.password, undefined);
      const payload = await jwt.verifyAsync(result.access_token);
      assert.equal(payload.role, account.role);
      assert.equal(payload.email, account.email);
      assert.equal(payload.sub, result.user.id);
      assert.ok(payload.exp > Math.floor(Date.now() / 1000));
      const profile = await request('/auth/me', result.access_token);
      assert.equal(profile.status, 200);
      const user = await profile.json() as { role: string; password?: string };
      assert.equal(user.role, account.role);
      assert.equal(user.password, undefined);
      tokens.set(account.role, result.access_token);
      console.log(`PASS: ${account.role} logs in through /auth/login, receives a valid signed JWT with its role, and accesses /auth/me without password exposure.`);
    }
    const adminResponse = await request('/users', tokens.get('ADMIN'));
    assert.equal(adminResponse.status, 200);
    const users = await adminResponse.json() as Array<{ id: string; role: string; password?: string }>;
    assert.ok(users.every((user) => !('password' in user)));
    assert.equal((await request('/users', tokens.get('FACULTY'))).status, 403);
    assert.equal((await request('/users')).status, 401);
    assert.equal((await request('/users', `${tokens.get('ADMIN')}invalid`)).status, 401);
    console.log('PASS: Admin user listing succeeds; faculty, unauthenticated callers, and invalid JWTs are rejected.');

    // Sign a student-role test token through the existing JwtService. Reuse a real
    // student subject if present; no student records or credentials are modified.
    const student = await prisma.user.findFirst({ where: { role: 'STUDENT' }, select: { id: true } });
    const studentToken = await jwt.signAsync({ sub: student?.id ?? 'demo-student-permission-check', role: 'STUDENT' });
    assert.equal((await request('/users', studentToken)).status, 403);
    assert.equal((await request('/documents/upload', studentToken, {})).status, 403);
    assert.equal((await request('/documents/upload', tokens.get('FACULTY'), {})).status, 400);
    assert.equal((await request('/documents/upload', tokens.get('ADMIN'), {})).status, 400);
    console.log('PASS: Student-role JWT cannot access admin or upload routes. Faculty/admin pass the upload guards and reach required-file validation (400). No PDF or AI requests were made.');

    const probeEmail = `role-check-${randomBytes(8).toString('hex')}@academix.local`;
    for (const role of ['FACULTY', 'ADMIN']) {
      assert.equal((await request('/auth/register', undefined, {
        name: 'Role verification', email: probeEmail, password: randomBytes(24).toString('base64url'), role,
      })).status, 400);
    }
    assert.equal(await prisma.user.findUnique({ where: { email: probeEmail } }), null);
    console.log('PASS: Public registration rejects both privileged roles and creates no account.');
  } finally {
    await app.close();
    // PrismaService currently has no shutdown hook; close its pool explicitly.
    await app.get(PrismaService).$disconnect();
  }
}

main().catch(() => {
  console.error('Demo verification failed. Check demo credentials, database connectivity, and application configuration. Sensitive response bodies and tokens are not logged.');
  process.exitCode = 1;
});
