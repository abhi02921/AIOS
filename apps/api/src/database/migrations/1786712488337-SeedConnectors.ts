import type { MigrationInterface, QueryRunner } from 'typeorm';

const GITHUB_CONNECTOR_ID = '01900000-0000-7000-8000-000000000020';
const SLACK_CONNECTOR_ID = '01900000-0000-7000-8000-000000000021';
const CUSTOM_MCP_CONNECTOR_ID = '01900000-0000-7000-8000-000000000022';

const githubOauth = {
  authorizeUrl: 'https://github.com/login/oauth/authorize',
  tokenUrl: 'https://github.com/login/oauth/access_token',
  scopes: ['repo', 'read:org'],
  clientIdEnv: 'GITHUB_OAUTH_CLIENT_ID',
  clientSecretEnv: 'GITHUB_OAUTH_CLIENT_SECRET',
};

const slackOauth = {
  authorizeUrl: 'https://slack.com/oauth/v2/authorize',
  tokenUrl: 'https://slack.com/api/oauth.v2.access',
  scopes: ['channels:read', 'chat:write', 'users:read'],
  clientIdEnv: 'SLACK_OAUTH_CLIENT_ID',
  clientSecretEnv: 'SLACK_OAUTH_CLIENT_SECRET',
};

export class SeedConnectors1786712488337 implements MigrationInterface {
  name = 'SeedConnectors1786712488337';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO app.connectors (id, key, name, description, kind, auth_type, mcp_url, oauth_config, is_seed)
       VALUES
         ($1, 'github', 'GitHub', 'Official GitHub MCP (repos, issues, PRs).', 'mcp', 'oauth2', 'https://api.githubcopilot.com/mcp/', $2::jsonb, true),
         ($3, 'slack', 'Slack', 'Official Slack MCP (channels, messages, users).', 'mcp', 'oauth2', 'https://mcp.slack.com/mcp', $4::jsonb, true),
         ($5, 'custom_mcp', 'Custom MCP', 'Connect any Streamable HTTP MCP server with a bearer token or URL.', 'mcp', 'bearer', NULL, '{}'::jsonb, true)`,
      [
        GITHUB_CONNECTOR_ID,
        JSON.stringify(githubOauth),
        SLACK_CONNECTOR_ID,
        JSON.stringify(slackOauth),
        CUSTOM_MCP_CONNECTOR_ID,
      ],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM app.connectors WHERE id IN ($1, $2, $3)`,
      [GITHUB_CONNECTOR_ID, SLACK_CONNECTOR_ID, CUSTOM_MCP_CONNECTOR_ID],
    );
  }
}
