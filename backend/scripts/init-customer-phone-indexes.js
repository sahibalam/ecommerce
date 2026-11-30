const Customer = require("../src/models/Customer");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

async function main() {
  await connectDatabase();

  const duplicates = await Customer.aggregate([
    {
      $match: {
        verifiedPhoneNumber: {
          $type: "string",
          $gt: ""
        }
      }
    },
    {
      $group: {
        _id: "$verifiedPhoneNumber",
        count: { $sum: 1 }
      }
    },
    { $match: { count: { $gt: 1 } } },
    { $count: "duplicateGroups" }
  ]);

  const duplicateGroups =
    duplicates[0]?.duplicateGroups || 0;

  console.log("Duplicate verified phone groups:", duplicateGroups);

  if (duplicateGroups > 0) {
    throw new Error(
      "Duplicate verified numbers detected. No changes made."
    );
  }

  if (!process.argv.includes("--apply")) {
    console.log("DRY RUN PASSED");
    console.log("NO INDEX CREATED");
    return;
  }

  await Customer.collection.createIndex(
    { verifiedPhoneNumber: 1 },
    {
      name: "uq_customer_verified_phone_v1",
      unique: true,
      partialFilterExpression: {
        verifiedPhoneNumber: {
          $type: "string",
          $gt: ""
        }
      }
    }
  );

  console.log("VERIFIED PHONE UNIQUE INDEX CREATED");
}

main()
  .catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
