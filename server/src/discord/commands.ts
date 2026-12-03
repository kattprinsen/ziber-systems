import { eq, asc } from 'drizzle-orm'
import { db } from '../db/index.js'
import { log } from '../logger.js'
import { tasks } from '../db/schema.js'
import { recordTaskCompletion } from './task-completions.js'
import { BacklogError, createBacklogPullRequest } from './backlog.js'

export interface GatewayMessage {
  author: { id: string; username: string; global_name?: string | null }
  content: string
  channel_id: string
  mentions?: Array<{
    id: string
    username: string
    global_name?: string | null
    member?: { nick?: string | null }
  }>
}

// Returns a reply string if the message was a recognised command, null otherwise.
export async function handleCommand(prefix: string, msg: GatewayMessage): Promise<string | null> {
  if (!msg.content.startsWith(prefix)) return null

  const commandText = msg.content.slice(prefix.length).trim()
  const [cmd] = commandText.toLowerCase().split(/\s+/)
  if (!cmd) return null

  const [task] = await db.select().from(tasks).where(eq(tasks.command, cmd))
  if (!task && cmd === 'feature') {
    const input = commandText.slice(cmd.length).trim()
    const separator = input.indexOf('|')
    const title = separator < 0 ? '' : input.slice(0, separator).trim()
    const description = separator < 0 ? '' : input.slice(separator + 1).trim()
    if (!title || !description || title.length > 120 || description.length > 1500) {
      return `Usage: \`${prefix}feature Title | Description\` (title: 1–120 characters; description: 1–1500 characters).`
    }
    try {
      const url = await createBacklogPullRequest({
        title,
        description,
        author: msg.author.global_name ?? msg.author.username,
      })
      return `✅ Backlog pull request created: ${url}`
    } catch (err) {
      log.error({ err }, 'Failed to create Discord backlog item')
      if (err instanceof BacklogError) {
        return `❌ ${err.message}${err.branchUrl ? ` Check the branch before retrying: ${err.branchUrl}` : ''}`
      }
      return '❌ Could not create the backlog item. Check the server logs before retrying.'
    }
  }
  if (!task) {
    const all = await db.select({ command: tasks.command, name: tasks.name }).from(tasks).orderBy(asc(tasks.name))
    if (all.length === 0) return `❓ Unknown command \`${prefix}${cmd}\`. No tasks have been set up yet.`
    const list = all.map((t) => `• \`${prefix}${t.command}\` — ${t.name}`).join('\n')
    return `❓ Unknown command \`${prefix}${cmd}\`. Available commands:\n${list}`
  }

  const mentionedParticipants = msg.mentions?.map((mention) => ({
    discordId: mention.id,
    discordName: mention.username,
    displayName: mention.member?.nick ?? mention.global_name ?? mention.username,
  }))
  const participants = mentionedParticipants?.length
    ? mentionedParticipants
    : [{
      discordId: msg.author.id,
      discordName: msg.author.username,
      displayName: msg.author.global_name ?? msg.author.username,
    }]
  const recorded = recordTaskCompletion(task.id, 'discord', participants)
  const participant = recorded.participants.join(', ')

  // Clear snooze on scheduled tasks when manually completed
  if (task.snoozedUntil) {
    await db.update(tasks).set({ snoozedUntil: null }).where(eq(tasks.id, task.id))
  }

  log.info({ taskId: task.id, task: task.name, member: participant }, 'Task logged via Discord command')

  return `✅ **${task.name}** logged for ${participant}!`
}
