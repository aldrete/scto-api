// Origin for the API's self-calls (MCP tool execution / chat tool loop).
// Same-process HTTP so guards, validation and audit always run.
export function selfOrigin(): string {
  return `http://127.0.0.1:${process.env.PORT || 3000}`;
}
