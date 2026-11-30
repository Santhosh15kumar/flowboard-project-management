import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import pool from "../config/database.js";
import type {
  AuthResponse,
  LoginInput,
  RegisterInput,
  AuthUser,
} from "../types/auth.types.js";

interface UserRow extends RowDataPacket {
  id: number;
  name: string;
  email: string;
  password_hash: string;
}

export class AuthServiceError extends Error {
  constructor(
    message: string,
    public statusCode: number,
  ) {
    super(message);
    this.name = "AuthServiceError";
  }
}

function generateToken(user: AuthUser): string {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error("JWT_SECRET is not configured");
  }

  return jwt.sign({ email: user.email }, secret, {
    subject: String(user.id),
    expiresIn: (process.env.JWT_EXPIRES_IN ||
      "1h") as jwt.SignOptions["expiresIn"],
  });
}

export async function registerUser(
  input: RegisterInput,
): Promise<AuthResponse> {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!name || !email || !password) {
    throw new AuthServiceError("Name, email and password are required", 400);
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AuthServiceError("Invalid email address", 400);
  }

  if (password.length < 8) {
    throw new AuthServiceError(
      "Password must contain at least 8 characters",
      400,
    );
  }

  if (Buffer.byteLength(password, "utf8") > 72) {
    throw new AuthServiceError("Password must not exceed 72 bytes", 400);
  }

  const [existingUsers] = await pool.execute<UserRow[]>(
    "SELECT id FROM users WHERE email = ? LIMIT 1",
    [email],
  );

  if (existingUsers.length > 0) {
    throw new AuthServiceError("Email is already registered", 409);
  }

  const passwordHash = await bcrypt.hash(password, 12);

  try {
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO users (name, email, password_hash)
       VALUES (?, ?, ?)`,
      [name, email, passwordHash],
    );

    const user: AuthUser = {
      id: result.insertId,
      name,
      email,
    };

    return {
      user,
      token: generateToken(user),
    };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    ) {
      throw new AuthServiceError("Email is already registered", 409);
    }

    throw error;
  }
}

export async function loginUser(input: LoginInput): Promise<AuthResponse> {
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!email || !password) {
    throw new AuthServiceError("Email and password are required", 400);
  }

  const [users] = await pool.execute<UserRow[]>(
    `SELECT id, name, email, password_hash
     FROM users
     WHERE email = ?
     LIMIT 1`,
    [email],
  );

  const userRecord = users[0];

  if (!userRecord) {
    throw new AuthServiceError("Invalid email or password", 401);
  }

  const passwordMatches = await bcrypt.compare(
    password,
    userRecord.password_hash,
  );

  if (!passwordMatches) {
    throw new AuthServiceError("Invalid email or password", 401);
  }

  const user: AuthUser = {
    id: userRecord.id,
    name: userRecord.name,
    email: userRecord.email,
  };

  return {
    user,
    token: generateToken(user),
  };
}
