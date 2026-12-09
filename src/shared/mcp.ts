export const DEFAULT_MCP_PORT = 47321

export interface McpStatus {
  enabled: boolean
  url: string | null
  token: string | null
  error: string | null
}

export function mcpAddCommand(url: string, token: string): string {
  return `claude mcp add --scope user --transport http nobi ${url} --header "Authorization: Bearer ${token}"`
}
