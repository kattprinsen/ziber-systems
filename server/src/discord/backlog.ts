import { randomUUID } from 'node:crypto'

interface BacklogItem {
  title: string
  description: string
  author: string
}

export class BacklogError extends Error {
  constructor(message: string, readonly branchUrl?: string, options?: ErrorOptions) {
    super(message, options)
  }
}

function config(): { token: string; owner: string; repo: string } {
  const token = process.env.GITHUB_BACKLOG_TOKEN?.trim()
  const repository = process.env.GITHUB_BACKLOG_REPOSITORY?.trim()
  if (!token || !repository) {
    throw new BacklogError('Backlog creation is not configured.')
  }
  const match = /^([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_.-]+)$/.exec(repository)
  if (!match || match[2] === '.' || match[2] === '..') {
    throw new BacklogError('The backlog repository configuration is invalid.')
  }
  return { token, owner: match[1], repo: match[2] }
}

async function githubRequest(path: string, token: string, method = 'GET', body?: object): Promise<unknown> {
  const response = await fetch(`https://api.github.com${path}`, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error(`GitHub request failed (${response.status})`)
  return response.json() as Promise<unknown>
}

function field(value: unknown, key: string): string {
  if (typeof value !== 'object' || value === null || !(key in value)) {
    throw new Error(`GitHub response is missing ${key}`)
  }
  const result = Reflect.get(value, key)
  if (typeof result !== 'string' || !result) throw new Error(`GitHub response has invalid ${key}`)
  return result
}

function quoted(value: string): string {
  return value.replace(/\r\n?/g, '\n').split('\n').map((line) => `> ${line}`).join('\n')
}

export async function createBacklogPullRequest(item: BacklogItem): Promise<string> {
  const { token, owner, repo } = config()
  const root = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
  const repository = await githubRequest(root, token)
  const base = field(repository, 'default_branch')
  const ref = await githubRequest(`${root}/git/ref/heads/${base.split('/').map(encodeURIComponent).join('/')}`, token)
  if (typeof ref !== 'object' || ref === null || !('object' in ref)) throw new Error('GitHub response is missing ref object')
  const sha = field(Reflect.get(ref, 'object'), 'sha')

  const id = randomUUID()
  const branch = `backlog/discord-${id}`
  const branchUrl = `https://github.com/${owner}/${repo}/tree/${branch}`
  const date = new Date().toISOString().slice(0, 10)
  const title = item.title.replace(/[\r\n]+/g, ' ')
  const author = item.author.replace(/[\r\n]+/g, ' ')
  const markdown = [
    `# ${title}`,
    '',
    `- **Status:** Needs refinement`,
    `- **Author:** ${author}`,
    `- **Date:** ${date} (UTC)`,
    `- **Source:** Discord`,
    '',
    '## What is the change?',
    '',
    quoted(item.description),
    '',
    '## Why?',
    '',
    'To be clarified.',
    '',
    '## Acceptance criteria',
    '',
    '- To be defined.',
    '',
    '## Risk assessment',
    '',
    'To be assessed.',
    '',
    '## Dependencies and open questions',
    '',
    'To be identified.',
    '',
  ].join('\n')

  try {
    await githubRequest(`${root}/git/refs`, token, 'POST', { ref: `refs/heads/${branch}`, sha })
    await githubRequest(`${root}/contents/backlog/${date}-${id}.md`, token, 'PUT', {
      message: `Add backlog item: ${title}`,
      content: Buffer.from(markdown, 'utf8').toString('base64'),
      branch,
    })
    const pull = await githubRequest(`${root}/pulls`, token, 'POST', {
      title: `Backlog: ${title}`,
      head: branch,
      base,
      body: 'Backlog item submitted through Discord. Refine the item before implementation.',
    })
    const url = field(pull, 'html_url')
    if (!url.toLowerCase().startsWith(`https://github.com/${owner}/${repo}/pull/`.toLowerCase())) {
      throw new Error('GitHub response has an invalid pull request URL')
    }
    return url
  } catch (err) {
    throw new BacklogError('GitHub could not finish creating the pull request.', branchUrl, { cause: err })
  }
}
