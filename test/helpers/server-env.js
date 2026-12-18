'use strict';

// Pacifica Lookup: every upstream the server can contact, redirected to the fake.
// These variables already exist in server.js (lines 63-65, 580, 592); no production
// code change is needed to test against a fake.

function serverEnv(fakeUrl) {
  return {
    PACIFICA_API_BASE: `${fakeUrl}/api/v1`,
    DOCS_BASE_URL: `${fakeUrl}/docs`,
    STATUS_BASE_URL: `${fakeUrl}/status`,
    ARBITRUM_RPC_URL: `${fakeUrl}/arbitrum-one`,
    ARBITRUM_SEPOLIA_RPC_URL: `${fakeUrl}/arbitrum-sepolia`
  };
}

module.exports = { serverEnv };
