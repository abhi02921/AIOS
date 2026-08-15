import type { JsonObject, JsonSchema } from '@aios/shared';

export interface McpToolDefinition {
  name: string;
  description?: string;
  inputSchema?: JsonSchema;
}

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string;
  result?: unknown;
  error?: { message?: string; code?: number };
}

export class McpHttpClient {
  async listTools(url: string, accessToken?: string | null): Promise<McpToolDefinition[]> {
    await this.request(url, accessToken, 'initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'aios', version: '0.1.0' },
    });
    await this.request(url, accessToken, 'notifications/initialized', {}, true);
    const listed = (await this.request(url, accessToken, 'tools/list', {})) as {
      tools?: Array<{ name: string; description?: string; inputSchema?: JsonSchema }>;
    };
    return (listed.tools ?? []).map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
    }));
  }

  async callTool(
    url: string,
    accessToken: string | null | undefined,
    name: string,
    args: JsonObject,
  ): Promise<unknown> {
    return this.request(url, accessToken, 'tools/call', { name, arguments: args });
  }

  private async request(
    url: string,
    accessToken: string | null | undefined,
    method: string,
    params: JsonObject,
    notification = false,
  ): Promise<unknown> {
    const body: JsonObject = notification
      ? { jsonrpc: '2.0', method, params }
      : { jsonrpc: '2.0', id: Date.now(), method, params };

    const headers: Record<string, string> = {
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      throw new Error(`MCP ${method} failed with HTTP ${response.status}`);
    }
    if (notification) {
      return undefined;
    }

    const payload = await this.readPayload(response);
    if (payload.error) {
      throw new Error(payload.error.message ?? `MCP ${method} error`);
    }
    return payload.result;
  }

  private async readPayload(response: Response): Promise<JsonRpcResponse> {
    const contentType = response.headers.get('content-type') ?? '';
    const text = await response.text();
    if (contentType.includes('text/event-stream')) {
      const dataLine = text
        .split('\n')
        .map((line) => line.trim())
        .find((line) => line.startsWith('data:'));
      if (!dataLine) {
        throw new Error('MCP SSE response had no data');
      }
      return JSON.parse(dataLine.slice(5).trim()) as JsonRpcResponse;
    }
    return JSON.parse(text) as JsonRpcResponse;
  }
}
