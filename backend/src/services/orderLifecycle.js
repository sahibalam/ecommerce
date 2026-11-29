const transitions = Object.freeze({
  confirmed: "processing",
  processing: "packed",
  packed: "shipped",
  shipped: "delivered"
});

function canTransition(from, to) {
  return Object.hasOwn(transitions, from) &&
    transitions[from] === to;
}

function nextStatus(status) {
  return Object.hasOwn(transitions, status)
    ? transitions[status]
    : null;
}

module.exports = {
  canTransition,
  nextStatus
};
