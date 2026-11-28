const dns = require("node:dns");
const env = require("./env");

let configured = false;

function configureDNS() {
  if (configured) {
    return;
  }

  if (
    env.NODE_ENV === "development" &&
    env.DNS_SERVERS.length > 0
  ) {
    dns.setServers(env.DNS_SERVERS);

    console.log(
      "Development DNS configured:",
      dns.getServers()
    );
  }

  configured = true;
}

module.exports = configureDNS;