"use strict";

const Event = require("../models/BotClapEventOutbox");

const STATUSES = Object.freeze([
  "pending",
  "processing",
  "retry",
  "accepted",
  "failed",
  "cancelled"
]);

function createMonitoringService({
  EventModel = Event
} = {}) {

  async function getSummary() {
    const rows = await EventModel.aggregate([
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 }
        }
      }
    ]).option({
      maxTimeMS: 5000
    });

    const counts = Object.fromEntries(
      STATUSES.map(status => [status, 0])
    );

    for (const row of rows) {
      if (
        STATUSES.includes(row._id) &&
        Number.isSafeInteger(row.count) &&
        row.count >= 0
      ) {
        counts[row._id] = row.count;
      }
    }

    return {
      counts,
      total: Object.values(counts)
        .reduce((sum, count) => sum + count, 0),
      awaitingProcessing:
        counts.pending + counts.retry
    };
  }

  async function getRecentEvents({
    status,
    limit = 20
  } = {}) {

    if (
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new Error("Invalid event limit");
    }

    if (
      status !== undefined &&
      !STATUSES.includes(status)
    ) {
      throw new Error("Invalid event status");
    }

    const filter = status ? { status } : {};

    const records = await EventModel.find(filter)
      .select(
        "_id eventType status attempts " +
        "occurredAt nextAttemptAt acceptedAt " +
        "finishedAt lastErrorCode"
      )
      .sort({
        occurredAt: -1,
        _id: -1
      })
      .limit(limit)
      .maxTimeMS(5000)
      .lean();

    return records.map(record => ({
      eventId: record._id,
      eventType: record.eventType,
      status: record.status,
      attempts: record.attempts,
      occurredAt: record.occurredAt,
      nextAttemptAt: record.nextAttemptAt || null,
      acceptedAt: record.acceptedAt || null,
      finishedAt: record.finishedAt || null,
      lastErrorCode:
        typeof record.lastErrorCode === "string" &&
        /^[A-Z0-9_]{1,80}$/.test(record.lastErrorCode)
          ? record.lastErrorCode
          : null
    }));
  }

  return {
    getSummary,
    getRecentEvents
  };
}

module.exports = {
  ...createMonitoringService(),
  createMonitoringService
};
