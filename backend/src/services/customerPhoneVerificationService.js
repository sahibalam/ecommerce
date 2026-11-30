const {
  initializeApp,
  getApps
} = require("firebase-admin/app");

const {
  getAuth
} = require("firebase-admin/auth");

const Customer = require("../models/Customer");
const { createHash } = require("node:crypto");

const env = require("../config/env");

async function requireVerifiedPhoneIndex() {
  const indexes = await Customer.collection.indexes();

  const valid = indexes.some(index => {
    const filter =
      index.partialFilterExpression?.verifiedPhoneNumber;

    return (
      index.name === "uq_customer_verified_phone_v1" &&
      index.unique === true &&
      Object.keys(index.key).length === 1 &&
      index.key.verifiedPhoneNumber === 1 &&
      filter?.$type === "string" &&
      filter?.$gt === "" &&
      Object.keys(filter).length === 2 &&
      Object.keys(index.partialFilterExpression).length === 1 &&
      !index.sparse &&
      !index.collation
    );
  });

  if (!valid) {
    throw failure(
      503,
      "PHONE_INDEX_REQUIRED",
      "Phone verification is currently unavailable"
    );
  }
}

async function consumeVerificationProof(decoded, customerId) {
  const proofId = createHash("sha256")
    .update(JSON.stringify([
      PROJECT_ID,
      decoded.uid,
      decoded.phone_number,
      decoded.auth_time
    ]))
    .digest("hex");

  const collection = Customer.db.collection(
    "customer_phone_verification_proofs"
  );

  try {
    await collection.insertOne({
      _id: proofId,
      customerId: String(customerId),
      createdAt: new Date()
    }, {
      writeConcern: { w: "majority" }
    });
  } catch (error) {
    if (error.code === 11000) {
      throw failure(
        409,
        "VERIFICATION_PROOF_USED",
        "Verification already used. Request a new OTP."
      );
    }
    throw error;
  }
}

const PROJECT_ID = "beauty-ecommerce-2ee01";
const APP_NAME = "beauty-phone-verification";

function failure(statusCode, code, message) {
  return Object.assign(new Error(message), {
    statusCode,
    code
  });
}

function getFirebaseAuth() {
  const app = getApps().find(
    item => item.name === APP_NAME
  ) || initializeApp({
    projectId: PROJECT_ID
  }, APP_NAME);

  return getAuth(app);
}

function presentStatus(customer) {
  const verified = Boolean(
    customer.phoneNumber &&
    customer.verifiedPhoneNumber === customer.phoneNumber &&
    customer.phoneVerifiedAt
  );

  return {
    phoneNumber: customer.phoneNumber || "",
    phoneVerified: verified,
    phoneVerifiedAt: verified
      ? customer.phoneVerifiedAt
      : null
  };
}

async function getPhoneStatus(customerId) {
  const customer = await Customer.findOne({
    _id: customerId,
    role: "customer",
    isActive: true
  }).select(
    "phoneNumber +verifiedPhoneNumber +phoneVerifiedAt"
  ).lean();

  if (!customer) {
    throw failure(
      404,
      "CUSTOMER_NOT_FOUND",
      "Customer account unavailable"
    );
  }

  return presentStatus(customer);
}

async function verifyCustomerPhone(customerId, idToken) {
  if (
    !env.CUSTOMER_PHONE_VERIFICATION_ENABLED
  ) {
    throw failure(
      503,
      "PHONE_VERIFICATION_DISABLED",
      "Phone verification is currently unavailable"
    );
  }

  if (
    typeof idToken !== "string" ||
    idToken.length > 8192 ||
    idToken.split(".").length !== 3
  ) {
    throw failure(
      400,
      "INVALID_TOKEN",
      "Invalid verification token"
    );
  }

  let decoded;

  try {
    decoded = await getFirebaseAuth().verifyIdToken(idToken);
  } catch {
    throw failure(
      401,
      "INVALID_FIREBASE_TOKEN",
      "Verification expired. Please request a new OTP."
    );
  }

  const phone = decoded.phone_number;
  const now = Math.floor(Date.now() / 1000);

  if (
    decoded.firebase?.sign_in_provider !== "phone" ||
    typeof decoded.uid !== "string" ||
    !decoded.uid ||
    typeof phone !== "string" ||
    !/^\+[1-9]\d{7,14}$/.test(phone) ||
    !Number.isInteger(decoded.auth_time) ||
    decoded.auth_time > now + 30 ||
    now - decoded.auth_time > 300
  ) {
    throw failure(
      400,
      "PHONE_VERIFICATION_REQUIRED",
      "A recent phone verification is required"
    );
  }

  if (
    phone === "+16505550101" &&
    process.env.NODE_ENV === "production"
  ) {
    throw failure(
      403,
      "TEST_PHONE_NOT_ALLOWED",
      "Test phone numbers are not allowed"
    );
  }

  await requireVerifiedPhoneIndex();

  const current = await Customer.findOne({
    _id: customerId,
    role: "customer",
    isActive: true,
    phoneNumber: phone
  }).select("_id").lean();

  if (!current) {
    throw failure(
      409,
      "PHONE_NUMBER_MISMATCH",
      "Verified number must match your profile number"
    );
  }

  await consumeVerificationProof(decoded, customerId);

  let customer;

  try {
    customer = await Customer.findOneAndUpdate({
    _id: customerId,
    role: "customer",
    isActive: true,
    phoneNumber: phone
  }, {
    $set: {
      verifiedPhoneNumber: phone,
      phoneVerifiedAt: new Date()
    }
  }, {
    returnDocument: "after",
    runValidators: true,
    writeConcern: { w: "majority" }
  }).select(
    "phoneNumber +verifiedPhoneNumber +phoneVerifiedAt"
  ).lean();

  } catch (error) {
    if (error.code === 11000) {
      throw failure(
        409,
        "PHONE_ALREADY_VERIFIED",
        "This mobile number is already linked to an account"
      );
    }
    throw error;
  }

  if (!customer) {
    throw failure(
      409,
      "PHONE_NUMBER_MISMATCH",
      "Verified number must match your profile number"
    );
  }

  // CRM synchronization must never block phone verification.
  if (
    process.env.BOTCLAP_CUSTOMER_ENQUEUE_ENABLED === "true"
  ) {
    try {
      const latest = await Customer.findOne({
        _id: customerId,
        role: "customer",
        isActive: true,
        phoneNumber: phone
      }).select(
        "_id role firstName lastName email phoneNumber " +
        "isActive communicationConsent crmProcessingOptOut " +
        "+verifiedPhoneNumber +phoneVerifiedAt"
      ).lean();

      if (latest) {
        const enqueue = require(
          "./botclapCustomerEnqueueService"
        );

        await enqueue.refreshRegisteredCustomer(latest);
      }
    } catch {
      console.warn("CRM_ENQUEUE_AFTER_VERIFICATION_UNAVAILABLE");
    }
  }

  return presentStatus(customer);
}

module.exports = {
  getPhoneStatus,
  verifyCustomerPhone
};
