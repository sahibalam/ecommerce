"use strict";

const {
  createCustomerSyncJob
} = require("./botclapCustomerSyncJob");

const {
  connectDatabase
} = require("../config/database");

const job = createCustomerSyncJob({
  connectDatabase
});

module.exports.handler = job.handler;
