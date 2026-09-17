# GW MCP interface bridge

GW MCP is the proposed connector boundary between HigherEd's governed service APIs and external systems or conversational interfaces. It is not an authority source and it does not bypass HigherEd authentication, authorization, consent, policy evaluation, or audit requirements.

Every web, SMS, voice, email, agent-console, or accessibility-device turn follows the same order:

1. Authenticate the caller and resolve the institutional subject.
2. Authorize the requested workspace operation before building NLP/model context.
3. Send the minimum consented context through a named GW MCP tool.
4. Return an answer with citations, next action, and authorization trace.
5. For changes, prepare a proposal first; validate and execute only through the owning service with step-up authentication and audit evidence.

The initial contract is in [gw-mcp.js](../src/contracts/gw-mcp.js). It defines `answer`, `propose_action`, `execute_action`, and notification-subscription tools for every published workspace. A concrete GW MCP endpoint has not been configured in this repository; the contract is intentionally adapter-ready rather than a simulated external integration.
