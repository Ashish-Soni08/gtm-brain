"use client"

import * as React from "react"
import { BookOpen, Check, FileText, RotateCcw, Save } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { useWorkspaceActions } from "./workspace-action-context"
import type { BaseDocument } from "@/lib/types"

export interface BaseDocWorkshopProps {
  activeSlug?: BaseDocument["slug"]
  documents: BaseDocument[]
}

export function BaseDocWorkshop({
  activeSlug = "strategy",
  documents: propDocs,
}: BaseDocWorkshopProps) {
  const ctx = useWorkspaceActions()
  const documents = ctx?.snapshot.baseDocs ?? propDocs

  const [slugOverride, setSlugOverride] = React.useState<{
    forProp: BaseDocument["slug"]
    slug: BaseDocument["slug"]
  } | null>(null)
  const [drafts, setDrafts] = React.useState<Record<string, string>>({})
  const [savedSlug, setSavedSlug] = React.useState<string | null>(null)
  const [failedSlug, setFailedSlug] = React.useState<string | null>(null)
  const selectedSlug =
    slugOverride?.forProp === activeSlug ? slugOverride.slug : activeSlug

  const activeDoc = documents.find((d) => d.slug === selectedSlug) ?? documents[0]
  if (!activeDoc) return null

  const draftContent = drafts[activeDoc.slug] ?? activeDoc.content
  const isDirty = draftContent.trim() !== activeDoc.content.trim()

  async function handleSave(doc: BaseDocument) {
    const content = drafts[doc.slug] ?? doc.content
    const ok = ctx
      ? await ctx.dispatchAction({
          type: "save_base_doc",
          slug: doc.slug,
          content,
        })
      : true
    if (!ok) {
      setSavedSlug(null)
      setFailedSlug(doc.slug)
      setTimeout(() => {
        setFailedSlug((curr) => (curr === doc.slug ? null : curr))
      }, 3200)
      return
    }
    setFailedSlug(null)
    setSavedSlug(doc.slug)
    setTimeout(() => {
      setSavedSlug((curr) => (curr === doc.slug ? null : curr))
    }, 2400)
  }

  function handleReset(doc: BaseDocument) {
    setDrafts((prev) => ({ ...prev, [doc.slug]: doc.content }))
  }

  return (
    <section className="flex flex-col gap-6" aria-label="Base documents workshop">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <BookOpen className="size-3.5 text-editorial-teal" aria-hidden="true" />
            <p className="text-[11px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
              Brain Configuration · Base Documents
            </p>
          </div>
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
            Base Document Workshop
          </h1>
          <p className="text-sm text-muted-foreground">
            Five canonical files GTM Brain reads before every email, brief, and proposal.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {failedSlug === activeDoc.slug ? (
            <Badge className="bg-editorial-rose-soft text-editorial-rose">
              Save failed
            </Badge>
          ) : isDirty ? (
            <Badge className="bg-editorial-amber-soft text-editorial-amber">
              Unsaved edits
            </Badge>
          ) : savedSlug === activeDoc.slug ? (
            <Badge className="bg-editorial-sage-soft text-editorial-sage">
              <Check className="mr-1 size-3" aria-hidden="true" />
              Saved to brain
            </Badge>
          ) : (
            <Badge variant="outline">In sync</Badge>
          )}
        </div>
      </header>

      <Tabs
        aria-label="Base document tabs"
        value={activeDoc.slug}
        onValueChange={(val) =>
          setSlugOverride({ forProp: activeSlug, slug: val as BaseDocument["slug"] })
        }
      >
        <TabsList className="w-full justify-start overflow-x-auto">
          {documents.map((doc) => {
            const docDirty =
              (drafts[doc.slug] ?? doc.content).trim() !== doc.content.trim()
            return (
              <TabsTrigger key={doc.slug} value={doc.slug} className="px-3">
                <span>{doc.title}</span>
                {docDirty ? (
                  <span
                    className="ml-1 size-1.5 rounded-full bg-editorial-amber"
                    aria-hidden="true"
                  />
                ) : null}
              </TabsTrigger>
            )
          })}
        </TabsList>

        {documents.map((doc) => {
          const text = drafts[doc.slug] ?? doc.content
          const dirty = text.trim() !== doc.content.trim()
          const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0

          return (
            <TabsContent key={doc.slug} value={doc.slug} className="pt-3">
              <div className="surface-card flex flex-col gap-4 rounded-lg p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <FileText
                        className="size-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="font-mono text-xs text-foreground">
                        {doc.filePath}
                      </span>
                      <Badge variant="secondary" className="capitalize">
                        {doc.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Applies to: {doc.appliesTo.join(", ")} · Updated {doc.updatedAt} by{" "}
                      {doc.updatedBy}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!dirty}
                      aria-label={`Revert ${doc.title}`}
                      onClick={() => handleReset(doc)}
                    >
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      Revert
                    </Button>
                    <Button
                      size="sm"
                      variant="default"
                      disabled={!dirty}
                      aria-label={`Save ${doc.title} to Brain`}
                      onClick={() => handleSave(doc)}
                    >
                      <Save className="size-3.5" aria-hidden="true" />
                      Save to Brain
                    </Button>
                  </div>
                </div>

                <Textarea
                  aria-label={`${doc.title} document editor`}
                  value={text}
                  onChange={(e) =>
                    setDrafts((prev) => ({ ...prev, [doc.slug]: e.target.value }))
                  }
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
                      e.preventDefault()
                      if (dirty) void handleSave(doc)
                    }
                  }}
                  rows={14}
                  className="min-h-[300px] font-mono text-[13px] leading-relaxed"
                />

                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    Shortcut: <kbd className="rounded border px-1 py-0.5 font-mono">Cmd/Ctrl+S</kbd>{" "}
                    to save directly to brain files
                  </span>
                  <span className="font-mono tabular-nums">{wordCount} words</span>
                </div>
              </div>
            </TabsContent>
          )
        })}
      </Tabs>
    </section>
  )
}
