"use strict";

const {
  createMigrationIdentity
} = require("./botclapEventMigrationIdentity");

const {
  matchesLookupIdentity
} = require("./botclapEventTransportIdentity");

function createIndexedEventLookup({
  AliasModel,
  OutboxModel,
  env = process.env
} = {}) {

  function enabled() {
    return env.BOTCLAP_EVENT_V2_LOOKUP_ENABLED === "true";
  }

  function scopeAllowed(scope) {
    return !!scope &&
      /^[a-f0-9]{24}$/.test(scope.clientId || "") &&
      /^[a-f0-9]{24}$/.test(scope.integrationId || "") &&
      scope.clientId ===
        env.BOTCLAP_NOTIFICATION_CLIENT_ID &&
      scope.integrationId ===
        env.BOTCLAP_NOTIFICATION_INTEGRATION_ID;
  }

  function revisionAllowed(revision) {
    return Number.isSafeInteger(revision) &&
      revision >= 0 &&
      String(revision) ===
        env.BOTCLAP_NOTIFICATION_APPROVED_REVISION;
  }

  async function read(Model, id) {
    return Model.findById(id)
      .read("primary")
      .readConcern("majority")
      .maxTimeMS(3000)
      .lean();
  }

  function aliasMatches(alias, expected) {
    return !!alias &&
      alias._id === expected._id &&
      alias.legacyEventId === expected.legacyEventId &&
      alias.clientId === expected.clientId &&
      alias.integrationId === expected.integrationId &&
      alias.integrationRevision ===
        expected.integrationRevision;
  }

  async function register(scope, event) {
    if (
      !enabled() ||
      !scopeAllowed(scope) ||
      !event ||
      !revisionAllowed(event.integrationRevision)
    ) throw Error("ALIAS_REGISTRATION_DENIED");

    const ids = createMigrationIdentity(scope, event);

    if (String(event._id) !== ids.legacyEventId) {
      throw Error("INVALID_OUTBOX_IDENTITY");
    }

    const expected = {
      _id: ids.universalEventId,
      legacyEventId: ids.legacyEventId,
      clientId: scope.clientId,
      integrationId: scope.integrationId,
      integrationRevision: event.integrationRevision
    };

    // Confirm the outbox record exists before registering.
    const persisted = await read(
      OutboxModel,
      expected.legacyEventId
    );

    if (
      !persisted ||
      persisted.integrationRevision !==
        expected.integrationRevision ||
      !matchesLookupIdentity(persisted, {
        ...scope,
        eventId: expected._id
      }, env)
    ) throw Error("OUTBOX_NOT_VERIFIED");

    if (
      !enabled() ||
      !scopeAllowed(scope) ||
      !revisionAllowed(event.integrationRevision)
    ) throw Error("ALIAS_AUTHORIZATION_CHANGED");

    try {
      const result = await AliasModel.updateOne(
        { _id: expected._id },
        { $setOnInsert: expected },
        {
          upsert: true,
          runValidators: true,
          timestamps: false,
          writeConcern: { w: "majority" },
          maxTimeMS: 3000
        }
      );

      if (result?.acknowledged !== true) {
        throw Error("ALIAS_WRITE_UNCONFIRMED");
      }

    } catch (error) {
      if (error.code !== 11000) throw error;
    }

    const stored = await read(
      AliasModel,
      expected._id
    );

    if (!aliasMatches(stored, expected)) {
      throw Error("ALIAS_IDENTITY_CONFLICT");
    }

    if (
      !enabled() ||
      !scopeAllowed(scope) ||
      !revisionAllowed(event.integrationRevision)
    ) throw Error("ALIAS_AUTHORIZATION_CHANGED");

    return expected._id;
  }

  async function resolve(input) {
    if (
      !input ||
      !enabled() ||
      !scopeAllowed(input) ||
      !/^[a-f0-9]{64}$/.test(input.eventId || "")
    ) return null;

    const alias = await read(
      AliasModel,
      input.eventId
    );

    if (
      !alias ||
      alias._id !== input.eventId ||
      alias.clientId !== input.clientId ||
      alias.integrationId !== input.integrationId ||
      !revisionAllowed(alias.integrationRevision) ||
      !/^[a-f0-9]{64}$/.test(alias.legacyEventId || "")
    ) return null;

    const event = await read(
      OutboxModel,
      alias.legacyEventId
    );

    if (
      !event ||
      event.integrationRevision !==
        alias.integrationRevision ||
      !enabled() ||
      !scopeAllowed(input) ||
      !revisionAllowed(event.integrationRevision) ||
      !matchesLookupIdentity(event, input, env)
    ) return null;

    return event;
  }

  return Object.freeze({
    register,
    resolve
  });
}

module.exports = {
  createIndexedEventLookup
};
