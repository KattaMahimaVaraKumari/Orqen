export const SLACK_HANDLER = 'mock.slack.notify';
export const LINEAR_HANDLER = 'mock.linear.createIssue';

export const ACTION_HANDLER_ORDER = [SLACK_HANDLER, LINEAR_HANDLER];

function deploymentState(triggerInput) {
  const deployment = triggerInput?.deployment;
  if (!deployment || typeof deployment !== 'object' || Array.isArray(deployment)) return 'unknown';
  return typeof deployment.state === 'string' ? deployment.state : 'unknown';
}

export function slackNotify(config, triggerInput) {
  return {
    handler: SLACK_HANDLER,
    channel: config.channel,
    delivered: true,
    message: config.detail || `Deployment state: ${deploymentState(triggerInput)}`,
  };
}

export function linearCreateIssue(config) {
  return {
    handler: LINEAR_HANDLER,
    title: config.title,
    created: true,
    issueKey: 'MOCK-1',
    detail: config.detail || '',
  };
}

export const MOCK_HANDLERS = Object.freeze({
  [SLACK_HANDLER]: slackNotify,
  [LINEAR_HANDLER]: linearCreateIssue,
});
