"use strict";

const {
  createEventJob
} = require("./botclapEventJob");

const {
  connectDatabase
} = require("../config/database");

module.exports.handler = createEventJob({
  connectDatabase
});
