"use client"

import * as React from "react"
import { Check, CheckCircle2, Copy, Mail, Send } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useWorkspaceActions } from "./workspace-action-context"
import type { FollowUpTone, WarmContact } from "@/lib/types"

export interface WarmNetworkQueueProps {
  heading: string
  voiceSummary: string
  contacts: WarmContact[]
  defaultTone?: FollowUpTone
}

const TONES: FollowUpTone[] = ["Concise", "Warm", "Direct"]

export function WarmNetworkQueue({
  heading,
  voiceSummary,
  contacts: propContacts,
  defaultTone = "Concise",
}: WarmNetworkQueueProps) {
  const ctx = useWorkspaceActions()
  const contacts = ctx?.snapshot.warmQueue ?? propContacts

  const [tone, setTone] = React.useState<FollowUpTone>(defaultTone)
  const [selectedId, setSelectedId] = React.useState<string>(contacts[0]?.id ?? "")
  const [editedBodies, setEditedBodies] = React.useState<Record<string, string>>({})
  const [copiedId, setCopiedId] = React.useState<string | null>(null)
  const [localSent, setLocalSent] = React.useState<Record<string, boolean>>({})

  const activeContact = contacts.find((c) => c.id === selectedId) ?? contacts[0]

  const effectiveContacts = contacts.map((c) => ({
    ...c,
    status: ctx ? c.status : localSent[c.id] ? ("sent" as const) : c.status,
  }))
  const dueCount = effectiveContacts.filter((c) => c.status === "due").length

  if (!activeContact) return null

  const bodyKey = `${activeContact.id}:${tone}`
  const messageBody = editedBodies[bodyKey] ?? activeContact.drafts[tone]
  const wordCount = messageBody.trim() ? messageBody.trim().split(/\s+/).length : 0
  const isSent =
    (ctx ? activeContact.status === "sent" : Boolean(localSent[activeContact.id])) ||
    activeContact.status === "sent"

  async function handleCopy() {
    try {
      await navigator.clipboard?.writeText(messageBody)
    } catch {
      // Clipboard may be restricted in headless contexts
    }
    setCopiedId(activeContact.id)
    setTimeout(() => {
      setCopiedId((curr) => (curr === activeContact.id ? null : curr))
    }, 1800)
  }

  async function handleMarkSent() {
    if (ctx) {
      await ctx.dispatchAction({
        type: "mark_followup_sent",
        id: activeContact.id,
        tone,
        message: messageBody,
      })
    } else {
      setLocalSent((prev) => ({ ...prev, [activeContact.id]: true }))
    }
  }

  return (
    <section className="flex flex-col gap-6" aria-label="Warm network follow-up queue">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Mail className="size-3.5 text-editorial-teal" aria-hidden="true" />
            <p className="text-[11px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
              Warm Network · Voice-Grounded Follow-Ups
            </p>
          </div>
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
            {heading}
          </h1>
          <p className="max-w-2xl text-xs text-muted-foreground">
            Grounded in <span className="font-mono text-foreground">voice.md</span>: {voiceSummary}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <ToggleGroup
            aria-label="Follow-up tone"
            variant="outline"
            size="sm"
            value={[tone]}
            onValueChange={(next) => {
              const first = next[0] as FollowUpTone | undefined
              if (first) setTone(first)
            }}
          >
            {TONES.map((t) => (
              <ToggleGroupItem key={t} value={t}>
                {t}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Badge variant="outline" className="tabular-nums">
            {dueCount} due today
          </Badge>
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-5">
        {/* Left contact queue */}
        <div className="surface-card flex flex-col divide-y divide-border overflow-hidden rounded-lg lg:col-span-2">
          {effectiveContacts.map((contact) => {
            const active = contact.id === activeContact.id
            const done = contact.status === "sent"
            return (
              <Button
                key={contact.id}
                variant="ghost"
                aria-label={`Select contact ${contact.name}`}
                onClick={() => setSelectedId(contact.id)}
                className={`h-auto w-full flex-col items-start gap-1 rounded-none px-4 py-3.5 text-left whitespace-normal ${
                  active ? "bg-muted/80" : ""
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">{contact.name}</span>
                  {done ? (
                    <Badge className="bg-editorial-sage-soft text-editorial-sage">Sent</Badge>
                  ) : (
                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                      {contact.daysQuiet}d quiet
                    </span>
                  )}
                </div>
                <span className="text-xs text-muted-foreground">
                  {contact.role} · {contact.company}
                </span>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="rounded bg-editorial-teal-soft px-1.5 py-0.5 text-[11px] font-medium text-editorial-teal">
                    {contact.play}
                  </span>
                  <span className="text-[11px] text-muted-foreground">{contact.relationship}</span>
                </div>
              </Button>
            )
          })}
        </div>

        {/* Right draft editor */}
        <div className="surface-card flex flex-col gap-4 rounded-lg p-5 lg:col-span-3">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-base font-semibold text-foreground">
                {activeContact.name}{" "}
                <span className="font-normal text-muted-foreground">
                  at {activeContact.company}
                </span>
              </h2>
              <p className="text-xs text-muted-foreground">{activeContact.reason}</p>
              <p className="font-mono text-[11px] text-muted-foreground">
                Source: {activeContact.source} · Play: {activeContact.play}
              </p>
            </div>
            <Badge variant="outline" className="tabular-nums">
              {wordCount} words
            </Badge>
          </div>

          <Textarea
            aria-label={`Draft message for ${activeContact.name}`}
            value={messageBody}
            onChange={(e) =>
              setEditedBodies((prev) => ({ ...prev, [bodyKey]: e.target.value }))
            }
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault()
                void handleCopy()
              }
            }}
            rows={7}
            className="min-h-[175px] text-[14px] leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-muted-foreground">
              Press <kbd className="rounded border px-1 py-0.5 font-mono">Cmd/Ctrl+Enter</kbd> to
              copy draft
            </span>

            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                aria-label={`Copy draft for ${activeContact.name}`}
                onClick={handleCopy}
              >
                {copiedId === activeContact.id ? (
                  <>
                    <Check className="size-3.5 text-editorial-sage" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5" aria-hidden="true" />
                    Copy draft
                  </>
                )}
              </Button>

              <Button
                size="sm"
                variant={isSent ? "secondary" : "default"}
                disabled={isSent}
                aria-label={`Mark follow-up sent for ${activeContact.name}`}
                onClick={handleMarkSent}
              >
                {isSent ? (
                  <>
                    <CheckCircle2 className="size-3.5 text-editorial-sage" aria-hidden="true" />
                    Marked Sent
                  </>
                ) : (
                  <>
                    <Send className="size-3.5" aria-hidden="true" />
                    Mark Sent
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
