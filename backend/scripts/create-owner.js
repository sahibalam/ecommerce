
const assert = require("node:assert/strict");
const { z } = require("zod");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Admin = require("../src/models/Admin");

const {
  hashPassword,
  validatePassword
} = require("../src/utils/adminPassword");

const ownerSchema = z.object({
  username: z.string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(50)
    .regex(/^[a-z0-9._-]+$/),

  email: z.string()
    .trim()
    .toLowerCase()
    .max(254)
    .email(),

  fullName: z.string()
    .trim()
    .min(2)
    .max(100),

  password: z.string()
    .min(12)
    .refine(
      value => Buffer.byteLength(value, "utf8") <= 72
    )
});

async function main() {
  // Development database only for now.
  assert.equal(
    env.NODE_ENV,
    "development"
  );

  assert.equal(
    env.MONGODB_DB_NAME,
    "beauty_ecommerce_dev"
  );

  assert.equal(
    new URL(env.MONGODB_URI).username,
    "beauty_ecommerce_dev_user"
  );

  const parsed = ownerSchema.safeParse({
    username: process.env.OWNER_USERNAME,
    email: process.env.OWNER_EMAIL,
    fullName: process.env.OWNER_FULL_NAME,
    password: process.env.OWNER_PASSWORD
  });

  if (!parsed.success) {
    console.error("Invalid owner information.");

    for (const issue of parsed.error.issues) {
      console.error(
        "Invalid field:",
        issue.path.join(".")
      );
    }

    process.exitCode = 1;
    return;
  }

  const {
    username,
    email,
    fullName,
    password
  } = parsed.data;

  delete process.env.OWNER_PASSWORD;

  validatePassword(password);

  const connection = await connectDatabase();

  assert.equal(
    connection.name,
    "beauty_ecommerce_dev"
  );

  try {
    const existingOwner = await Admin.findOne({
      role: "owner"
    }).lean();

    if (existingOwner) {
      console.error(
        "Owner account already exists."
      );

      console.error(
        "Existing account has not been modified."
      );

      process.exitCode = 1;
      return;
    }

    const passwordHash =
      await hashPassword(password);

    const owner = await Admin.create({
      username,
      email,
      fullName,
      passwordHash,
      role: "owner",
      isActive: true,
      passwordChangedAt: new Date()
    });

    console.log("\n===== OWNER ACCOUNT CREATED =====");
    console.log("Admin ID:", String(owner._id));
    console.log("Username:", owner.username);
    console.log("Full Name:", owner.fullName);
    console.log("Role:", owner.role);
    console.log("Active:", owner.isActive);
    console.log("Password Storage: Bcrypt");
    console.log("Database:", connection.name);
    console.log("=================================");

  } finally {
    await disconnectDatabase();
  }
}

main().catch(async error => {
  console.error(
    "Owner Creation Failed:",
    error.name
  );

  console.error(
    "Error Code:",
    error.code || "N/A"
  );

  await disconnectDatabase();

  process.exitCode = 1;
});
