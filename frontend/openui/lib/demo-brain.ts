import type {
  BrainActionRequest,
  BrainSnapshot,
  FollowUpTone,
} from "./types"

function createInitialDemoSnapshot(): BrainSnapshot {
  const approvals: BrainSnapshot["approvals"] = [
    {
      id: "apr-acme-pilot",
      title: "Acme Retail wants a paid 60-day pilot starting March 9",
      summary:
        "Anna Lind confirmed budget sign-off up to $24k for a two-warehouse telemetry pilot before annual rollout ($148k ARR).",
      context: "pipeline/acme-retail",
      entity: "Acme Retail",
      proposedBy: "Codex sync",
      source: "gong:call-2026-12-11-acme",
      sourceLabel: "Gong call · Dec 11",
      createdAt: "2026-12-11",
      status: "pending",
    },
    {
      id: "apr-bergstrom-eu",
      title: "Bergstrom Industrial requires Frankfurt EU data residency in DPA",
      summary:
        "InfoSec lead Lars Lindqvist flagged that SOC2 Type II plus EU-only event storage is a hard gate prior to procurement.",
      context: "security/bergstrom-industrial",
      entity: "Bergstrom Industrial",
      proposedBy: "Codex sync",
      source: "gmail:thread-88412",
      sourceLabel: "Gmail thread · Dec 12",
      createdAt: "2026-12-12",
      status: "pending",
    },
    {
      id: "apr-pricing-impl",
      title: "Update Offer rule: waive onboarding fee on 24-month annual prepay",
      summary:
        "Proposal pattern from Kestrel Health and Acme Retail shows buyers trade multi-year commitment for $0 implementation fee.",
      context: "commercial/pricing",
      entity: "Northstar Telemetry",
      proposedBy: "GTM advisor",
      source: "hubspot:deal-review-q4",
      sourceLabel: "HubSpot Q4 review · Dec 13",
      createdAt: "2026-12-13",
      status: "pending",
    },
  ]

  const questions: BrainSnapshot["questions"] = [
    {
      id: "q-acme-cfo",
      question:
        "Did Henrik Solberg (CFO, Acme Retail) approve moving the pilot start date from March 9 to March 2 if security finishes early?",
      context: "pipeline/acme-retail",
      entity: "Acme Retail",
      askedBy: "Memory compiler",
      askedAt: "2026-12-12",
      source: "slack:#deal-acme-retail",
      status: "open",
    },
    {
      id: "q-kestrel-champion",
      question:
        "Who owns final procurement sign-off at Kestrel Health Systems now that VP RevOps moved to an advisory role?",
      context: "pipeline/kestrel-health",
      entity: "Kestrel Health Systems",
      askedBy: "Deal health check",
      askedAt: "2026-12-13",
      source: "hubspot:deal-614",
      status: "open",
    },
    {
      id: "q-snowflake-ga",
      question:
        "Is the bidirectional Snowflake warehouse sync GA for Veldhoven Freight's January bake-off or still behind an opt-in flag?",
      context: "product/integrations",
      entity: "Veldhoven Freight",
      askedBy: "Sales engineering",
      askedAt: "2026-12-14",
      source: "linear:ENG-1420",
      status: "open",
    },
  ]

  const workflowSteps: BrainSnapshot["workflowSteps"] = [
    {
      id: "wf-1",
      title: "Send SOC2 Type II bridge letter + EU residency architecture note",
      workflow: "Enterprise security unblock",
      account: "Bergstrom Industrial",
      owner: "Ashish Soni",
      dueDate: "2026-12-15",
      status: "due",
    },
    {
      id: "wf-2",
      title: "Share mutual action plan with Anna Lind ahead of CFO review",
      workflow: "Pilot-to-annual conversion",
      account: "Acme Retail",
      owner: "Ashish Soni",
      dueDate: "2026-12-16",
      status: "due",
    },
    {
      id: "wf-3",
      title: "Deliver revised 24-month pricing table with implementation credit",
      workflow: "Q4 negotiation close",
      account: "Kestrel Health Systems",
      owner: "Elena Rostova",
      dueDate: "2026-12-17",
      status: "due",
    },
  ]

  const accounts: BrainSnapshot["accounts"] = [
    {
      id: "acme-retail",
      name: "Acme Retail",
      domain: "acmeretail.com",
      segment: "Mid-Market Retail Ops",
      arr: 148000,
      stage: "Negotiation",
      healthScore: 78,
      risk: "medium",
      owner: "Ashish Soni",
      closeDate: "2026-12-29",
      daysSinceLastTouch: 3,
      summary:
        "Replacing brittle homegrown ETL scripts across 14 distribution centers. Strong operational champion in Anna Lind; CFO Henrik Solberg wants a clean 60-day pilot exit criterion tied to SLA alert latency.",
      buyingCommittee: [
        {
          id: "bc-anna",
          name: "Anna Lind",
          role: "VP Operations",
          stance: "Champion",
          lastTouch: "2026-12-12",
          note: "Driving internal business case; wants pilot live in March.",
        },
        {
          id: "bc-henrik",
          name: "Henrik Solberg",
          role: "Chief Financial Officer",
          stance: "Evaluator",
          lastTouch: "2026-12-09",
          note: "Focused on 9-month payback and clean annual conversion cap.",
        },
        {
          id: "bc-priya",
          name: "Priya Nair",
          role: "Head of InfoSec",
          stance: "Neutral",
          lastTouch: "2026-12-10",
          note: "Reviewing SSO/SCIM checklist; no critical blockers raised.",
        },
      ],
      quotes: [
        {
          id: "qt-acme-1",
          speaker: "Anna Lind",
          role: "VP Operations",
          quote:
            "If we cut fulfillment exception triage from 45 minutes to under 5 minutes in two depots, Henrik signs the full rollout the same week.",
          date: "2026-12-11",
          source: "gong:call-2026-12-11-acme",
          sourceType: "call",
        },
        {
          id: "qt-acme-2",
          speaker: "Henrik Solberg",
          role: "CFO",
          quote:
            "Keep the pilot fee creditable toward year one and cap the annual uplift at 5% so legal does not reopen the redline.",
          date: "2026-12-09",
          source: "gmail:thread-acme-cfo",
          sourceType: "email",
        },
        {
          id: "qt-acme-3",
          speaker: "Priya Nair",
          role: "Head of InfoSec",
          quote:
            "Okta SCIM provisioning and audit log export to S3 look solid; just confirm retention window defaults.",
          date: "2026-12-10",
          source: "slack:#acme-security-review",
          sourceType: "slack",
        },
      ],
      objections: [
        "CFO wants explicit 60-day pilot opt-out clause and creditable pilot fee.",
        "InfoSec requested written confirmation of 90-day raw event purge schedule.",
      ],
      nextSteps: [
        "Send 1-page Mutual Action Plan with pilot KPI threshold to Anna Lind",
        "Attach S3 audit log retention policy memo for Priya Nair",
        "Schedule 15-minute CFO commercial sign-off call for Dec 18",
      ],
    },
    {
      id: "bergstrom-industrial",
      name: "Bergstrom Industrial",
      domain: "bergstrom-ind.de",
      segment: "Enterprise Manufacturing",
      arr: 220000,
      stage: "Security Review",
      healthScore: 44,
      risk: "high",
      owner: "Ashish Soni",
      closeDate: "2027-01-15",
      daysSinceLastTouch: 19,
      summary:
        "Largest open Q4/Q1 enterprise deal. Technical proof of value scored 9.2/10 with plant engineering, but momentum stalled 19 days ago inside EU InfoSec and procurement.",
      buyingCommittee: [
        {
          id: "bc-dieter",
          name: "Dieter Vogel",
          role: "VP Plant Engineering",
          stance: "Champion",
          lastTouch: "2026-11-26",
          note: "Loved the anomaly alerts during November sandbox trial.",
        },
        {
          id: "bc-lars",
          name: "Lars Lindqvist",
          role: "Director of Information Security",
          stance: "Blocker",
          lastTouch: "2026-12-12",
          note: "Holding sign-off until Frankfurt EU residency addendum is executed.",
        },
        {
          id: "bc-katrin",
          name: "Katrin Weber",
          role: "VP Procurement",
          stance: "Neutral",
          lastTouch: "2026-11-22",
          note: "Needs security green light before releasing MSA redlines.",
        },
      ],
      quotes: [
        {
          id: "qt-berg-1",
          speaker: "Lars Lindqvist",
          role: "Director of InfoSec",
          quote:
            "No telemetry payload from our Stuttgart lines can traverse US-East, even transiently. Send the signed Frankfurt architecture addendum.",
          date: "2026-12-12",
          source: "gmail:thread-88412",
          sourceType: "email",
        },
        {
          id: "qt-berg-2",
          speaker: "Dieter Vogel",
          role: "VP Plant Engineering",
          quote:
            "Engineering is ready to deploy in Q1. Unblock Lars and I will pull Katrin into a joint close call.",
          date: "2026-11-26",
          source: "gong:call-2026-11-26-bergstrom",
          sourceType: "call",
        },
      ],
      objections: [
        "Hard compliance gate on Frankfurt-only data residency in the DPA.",
        "19 days without executive touchpoint with Dieter Vogel.",
      ],
      nextSteps: [
        "Send signed EU data residency addendum + SOC2 bridge letter to Lars",
        "Brief Dieter Vogel with a 3-bullet unblock plan and request joint call",
        "Align legal on standard German governing-law rider before Dec 20",
      ],
    },
    {
      id: "northwind-logistics",
      name: "Northwind Logistics",
      domain: "northwindlogistics.io",
      segment: "Mid-Market Supply Chain",
      arr: 96000,
      stage: "Discovery",
      healthScore: 86,
      risk: "low",
      owner: "Elena Rostova",
      closeDate: "2027-01-28",
      daysSinceLastTouch: 2,
      summary:
        "Warm inbound referral from an existing customer advisor. COO Marta Kowalski wants unified carrier delay alerts across 6 regional hubs before Q1 peak.",
      buyingCommittee: [
        {
          id: "bc-marta",
          name: "Marta Kowalski",
          role: "Chief Operating Officer",
          stance: "Champion",
          lastTouch: "2026-12-13",
          note: "Executive sponsor and budget holder; moves fast.",
        },
        {
          id: "bc-jonas",
          name: "Jonas Berg",
          role: "Head of Data Platform",
          stance: "Supporter",
          lastTouch: "2026-12-13",
          note: "Already validated Postgres + Kafka connector compatibility.",
        },
      ],
      quotes: [
        {
          id: "qt-nw-1",
          speaker: "Marta Kowalski",
          role: "COO",
          quote:
            "Every late customs exception costs us $4,200 in detention fees. Show us live alerts on last month's CSV and we can skip a long RFP.",
          date: "2026-12-13",
          source: "gong:call-2026-12-13-northwind",
          sourceType: "call",
        },
      ],
      objections: [
        "Wants proof that historical CSV replay works in under one afternoon.",
      ],
      nextSteps: [
        "Run 30-minute live replay session on Northwind's anonymized Nov shipment file",
        "Draft fast-track annual order form at $96k ARR",
      ],
    },
    {
      id: "kestrel-health",
      name: "Kestrel Health Systems",
      domain: "kestrelhealth.org",
      segment: "Enterprise Healthcare Ops",
      arr: 185000,
      stage: "Proposal",
      healthScore: 52,
      risk: "high",
      owner: "Elena Rostova",
      closeDate: "2026-12-30",
      daysSinceLastTouch: 11,
      summary:
        "Strong clinical logistics fit, but commercial review slowed after their VP RevOps transitioned out and finance pushed back on the $18k implementation fee.",
      buyingCommittee: [
        {
          id: "bc-david",
          name: "David Park",
          role: "Director of Operations",
          stance: "Supporter",
          lastTouch: "2026-12-04",
          note: "Advocating for Northstar internally, needs fresh ROI proof for CFO.",
        },
        {
          id: "bc-rachel",
          name: "Rachel Cho",
          role: "VP Finance",
          stance: "Evaluator",
          lastTouch: "2026-12-02",
          note: "Flagged implementation fee against Q4 software budget freeze.",
        },
      ],
      quotes: [
        {
          id: "qt-kes-1",
          speaker: "David Park",
          role: "Director of Operations",
          quote:
            "Finance will sign before year-end if we fold onboarding into a 24-month agreement and keep cash outlay flat in Q1.",
          date: "2026-12-04",
          source: "hubspot:note-kestrel-1204",
          sourceType: "crm",
        },
      ],
      objections: [
        "Q4 software budget freeze blocks separate $18k implementation fee.",
        "Unclear executive sponsor after VP RevOps departure.",
      ],
      nextSteps: [
        "Present 24-month structure waiving implementation fee with Q1 ramp billing",
        "Confirm final economic buyer with David Park before Dec 18",
      ],
    },
    {
      id: "veldhoven-freight",
      name: "Veldhoven Freight",
      domain: "veldhovenfreight.nl",
      segment: "Mid-Market Supply Chain",
      arr: 112000,
      stage: "Evaluation",
      healthScore: 71,
      risk: "medium",
      owner: "Ashish Soni",
      closeDate: "2027-01-20",
      daysSinceLastTouch: 5,
      summary:
        "Technical bake-off against legacy BI alerts. Data team wants bidirectional Snowflake sync verified during January sprint.",
      buyingCommittee: [
        {
          id: "bc-tomasz",
          name: "Tomasz Nowak",
          role: "Head of Analytics",
          stance: "Champion",
          lastTouch: "2026-12-10",
          note: "Running side-by-side latency benchmark on EU freight routes.",
        },
      ],
      quotes: [
        {
          id: "qt-veld-1",
          speaker: "Tomasz Nowak",
          role: "Head of Analytics",
          quote:
            "Your schema drift detector already caught two bad EDI feeds our BI dashboards missed for a week.",
          date: "2026-12-10",
          source: "gong:call-2026-12-10-veldhoven",
          sourceType: "call",
        },
      ],
      objections: [
        "Needs GA confirmation on bidirectional Snowflake writeback.",
      ],
      nextSteps: [
        "Confirm Snowflake writeback timeline with Engineering (ENG-1420)",
        "Book benchmark review with Tomasz Nowak on Dec 19",
      ],
    },
  ]

  const deals: BrainSnapshot["deals"] = [
    {
      id: "deal-bergstrom",
      account: "Bergstrom Industrial",
      stage: "Security Review",
      arr: 220000,
      healthScore: 44,
      risk: "high",
      stalledDays: 19,
      owner: "Ashish Soni",
      closeDate: "2027-01-15",
      riskReason: "Stalled 19d on Frankfurt EU residency DPA addendum + silent champion.",
      recommendedAction: "Send signed EU DPA addendum and schedule 15m unblock call",
    },
    {
      id: "deal-kestrel",
      account: "Kestrel Health Systems",
      stage: "Proposal",
      arr: 185000,
      healthScore: 52,
      risk: "high",
      stalledDays: 11,
      owner: "Elena Rostova",
      closeDate: "2026-12-30",
      riskReason: "Champion transition + pushback on $18k implementation fee.",
      recommendedAction: "Offer 24-month option with $0 onboarding fee before Dec 18",
    },
    {
      id: "deal-acme",
      account: "Acme Retail",
      stage: "Negotiation",
      arr: 148000,
      healthScore: 78,
      risk: "medium",
      stalledDays: 3,
      owner: "Ashish Soni",
      closeDate: "2026-12-29",
      riskReason: "CFO wants explicit 60-day pilot KPI threshold before signing.",
      recommendedAction: "Deliver 1-page Mutual Action Plan with SLA alert target",
    },
    {
      id: "deal-veldhoven",
      account: "Veldhoven Freight",
      stage: "Evaluation",
      arr: 112000,
      healthScore: 71,
      risk: "medium",
      stalledDays: 5,
      owner: "Ashish Soni",
      closeDate: "2027-01-20",
      riskReason: "Pending confirmation of Snowflake bidirectional sync GA date.",
      recommendedAction: "Share ENG-1420 release date and lock benchmark sign-off",
    },
    {
      id: "deal-northwind",
      account: "Northwind Logistics",
      stage: "Discovery",
      arr: 96000,
      healthScore: 86,
      risk: "low",
      stalledDays: 2,
      owner: "Elena Rostova",
      closeDate: "2027-01-28",
      riskReason: "Healthy velocity; COO directly engaged and requested CSV replay.",
      recommendedAction: "Run live November shipment replay and send annual order form",
    },
  ]

  const economics: BrainSnapshot["economics"] = [
    {
      quarter: "Q1 2026",
      segment: "Mid-Market",
      pipelineArr: 480000,
      cacPaybackMonths: 11.4,
      ltvToCac: 3.6,
      winRatePct: 24,
    },
    {
      quarter: "Q2 2026",
      segment: "Mid-Market",
      pipelineArr: 590000,
      cacPaybackMonths: 10.2,
      ltvToCac: 4.1,
      winRatePct: 27,
    },
    {
      quarter: "Q3 2026",
      segment: "Enterprise",
      pipelineArr: 675000,
      cacPaybackMonths: 9.4,
      ltvToCac: 4.6,
      winRatePct: 29,
    },
    {
      quarter: "Q4 2026",
      segment: "Blended",
      pipelineArr: 761000,
      cacPaybackMonths: 8.6,
      ltvToCac: 5.1,
      winRatePct: 33,
    },
  ]

  const baseDocs: BrainSnapshot["baseDocs"] = [
    {
      slug: "strategy",
      title: "Strategy",
      filePath: "configuration/about-us/strategy.md",
      appliesTo: ["planning", "deals", "proposals", "quarterly reviews"],
      status: "approved",
      updatedAt: "2026-12-08",
      updatedBy: "ashish",
      summary:
        "Win mid-market and lower-enterprise operations teams replacing brittle ETL scripts with 60-day paid pilots that convert to $120k+ annual rollouts.",
      content: `# Strategy

## Q4 2026 Focus
- Land 60-day paid telemetry pilots ($20k-$25k) that credit 100% toward annual agreements ($100k-$220k ARR).
- Focus outbound and warm-network energy on Retail Operations, Supply Chain, and Industrial Manufacturing in North America and DACH.
- Keep CAC payback under 9 months by leading with live replay demos on customer CSV/warehouse samples instead of 6-week custom POCs.

## Non-Negotiable Bets
1. **EU data residency ready by default**: Frankfurt storage and DPA rider pre-approved so InfoSec never stalls enterprise close dates.
2. **Evidence-backed deal reviews**: Every commit forecast deal must have a named Economic Buyer quote and written pilot exit criterion.`,
    },
    {
      slug: "icp",
      title: "ICP",
      filePath: "configuration/about-us/icp.md",
      appliesTo: ["prospecting", "qualification", "account briefs", "campaigns"],
      status: "approved",
      updatedAt: "2026-12-05",
      updatedBy: "ashish",
      summary:
        "Operations-heavy companies (250-3,500 employees) running multi-site fulfillment, logistics, or manufacturing on Snowflake/Postgres with chronic exception latency.",
      content: `# Ideal Customer Profile

## Company Fit (Tier A)
- **Size**: 250 to 3,500 employees, $50M-$800M annual revenue.
- **Stack**: Snowflake or Postgres warehouse, ERP/WMS feeds, Slack/PagerDuty ops triage.
- **Trigger events**: New VP Operations or COO hire, warehouse expansion, missed SLA penalties, or BI alert fatigue.

## Buying Committee
- **Champion**: VP Operations, Head of Analytics, or VP Plant Engineering.
- **Economic Buyer**: CFO or COO focused on detention-fee reduction and 9-month payback.
- **Technical Gate**: Director of InfoSec (SOC2 Type II, Okta SCIM, EU residency).`,
    },
    {
      slug: "market",
      title: "Market",
      filePath: "configuration/about-us/market.md",
      appliesTo: ["positioning", "battlecards", "objections", "proposals"],
      status: "approved",
      updatedAt: "2026-12-02",
      updatedBy: "elena",
      summary:
        "We win against brittle in-house SQL cron jobs and slow generic BI dashboards by catching operational exceptions in under 5 minutes with root-cause lineage.",
      content: `# Market & Competition

## Primary Alternatives
1. **Homegrown SQL + Cron Alerts**: Free on paper, breaks silently on schema drift, burns 15+ engineering hours/week.
2. **Legacy BI Dashboards (Tableau / Power BI)**: Great for monthly board reporting, too slow for live depot exception triage.
3. **Observability Suites (Datadog / Monte Carlo)**: Built for DevOps/data infra teams, lack operational playbooks for COOs and depot managers.

## Where We Win
- First live exception replay in under 4 hours using existing warehouse tables.
- Plain-English root-cause context routed directly to ops owners with audit trail.`,
    },
    {
      slug: "voice",
      title: "Tone of voice",
      filePath: "configuration/about-us/voice.md",
      appliesTo: ["emails", "warm network", "copy", "follow-ups", "posts"],
      status: "approved",
      updatedAt: "2026-12-10",
      updatedBy: "ashish",
      summary:
        "Direct, concrete, peer-to-peer. Lead with verified customer facts, keep follow-ups under 90 words, zero filler pleasantries or exclamation-mark hype.",
      content: `# Tone of Voice

## How We Sound
- **Direct and grounded**: Reference the exact metric, call date, or problem the person raised.
- **Short**: Follow-ups stay under 90 words with one concrete question and one clear next step.
- **Calm authority**: No "just circling back", no "hope this finds you well", no hype adjectives ("revolutionary", "game-changing").

## Example Opener
- Good: "Anna - attached the 1-page pilot exit criteria we discussed Thursday so Henrik can verify the 5-minute triage target."
- Avoid: "Hope you are having an amazing week! Just wanted to bump this to the top of your inbox!"`,
    },
    {
      slug: "offer",
      title: "Offer",
      filePath: "configuration/about-us/offer.md",
      appliesTo: ["pricing", "proposals", "negotiations", "pilots"],
      status: "draft",
      updatedAt: "2026-12-13",
      updatedBy: "elena",
      summary:
        "60-Day Operational Telemetry Pilot ($24k, 100% creditable) converting to $96k-$220k annual deployment; waive $18k onboarding fee on 24-month prepay.",
      content: `# Offer & Pricing

## 60-Day Paid Pilot
- **Price**: $24,000 flat for up to 2 sites / 5 data streams.
- **Credit rule**: 100% credited toward Year 1 annual contract when signed within 15 days of pilot completion.
- **Guaranteed output**: Live exception alerts cutting triage time by >= 70% against baseline.

## Annual Rollout Tiers
- **Growth (up to 6 sites)**: $96,000 / year
- **Scale (up to 20 sites)**: $148,000 / year
- **Enterprise (unlimited + EU dedicated)**: $220,000 / year
- **Commercial lever**: Waive $18,000 implementation fee in exchange for 24-month term.`,
    },
  ]

  const warmQueue: BrainSnapshot["warmQueue"] = [
    {
      id: "warm-anna",
      name: "Anna Lind",
      company: "Acme Retail",
      role: "VP Operations",
      relationship: "Tier A Prospect",
      daysQuiet: 4,
      play: "Pick up the thread",
      reason: "Promised 1-page pilot exit criteria ahead of Henrik's CFO review on Dec 18.",
      source: "gong:call-2026-12-11-acme",
      defaultTone: "Concise",
      drafts: {
        Concise:
          "Anna - attached the 1-page pilot exit plan from Thursday's call: 2 depots live March 9, <5 min exception triage target, and full $24k pilot credit toward year one. Does this give Henrik everything he needs before Thursday's 15-minute review?",
        Warm:
          "Hi Anna, thanks again for walking us through the depot exception workflow on Thursday. I put together the 1-page pilot exit plan with the <5 minute triage target and creditable $24k pilot fee so Henrik has clean numbers ahead of Thursday's review. Let me know if anything should be adjusted before we send it over.",
        Direct:
          "Anna - here is the pilot exit sheet for Henrik: March 9 start, two depots, <5 min triage SLA, $24k credited in full to the $148k annual term. Confirm if we should lock Thursday 10:00 CET with Henrik to sign off.",
      },
      status: "due",
    },
    {
      id: "warm-tomasz",
      name: "Tomasz Nowak",
      company: "Veldhoven Freight",
      role: "Head of Analytics",
      relationship: "Tier A Prospect",
      daysQuiet: 5,
      play: "Pick up the thread",
      reason: "Waiting on Snowflake writeback timeline before locking January benchmark.",
      source: "gong:call-2026-12-10-veldhoven",
      defaultTone: "Direct",
      drafts: {
        Concise:
          "Tomasz - engineering confirmed bidirectional Snowflake writeback enters GA January 8 (ahead of your sprint). Want me to enable the opt-in flag in your sandbox this week so you can benchmark EDI drift end-to-end?",
        Warm:
          "Hi Tomasz, great news after our benchmark call last week: engineering confirmed bidirectional Snowflake writeback hits GA on January 8, right before your sprint kicks off. Happy to turn on the flag in your sandbox this week so your team can test it ahead of our Dec 19 review.",
        Direct:
          "Tomasz - Snowflake bidirectional sync is GA Jan 8 (ENG-1420). I can turn it on in your Veldhoven sandbox tomorrow so you have real numbers for Dec 19. Should I activate it for your staging schema?",
      },
      status: "due",
    },
    {
      id: "warm-claire",
      name: "Claire Moreau",
      company: "Verve Capital",
      role: "Operating Partner",
      relationship: "Partner",
      daysQuiet: 94,
      play: "Ask for an opinion",
      reason: "94 days quiet; recently shared a note on portfolio supply-chain margin pressure.",
      source: "linkedin:post-2026-12-07-claire",
      defaultTone: "Warm",
      drafts: {
        Concise:
          "Claire - saw your note on detention fees eating Q4 gross margin across European logistics portfolios. We just published a 1-page benchmark from 12 mid-market depots on cutting exception triage below 5 minutes. Worth sending over for your take?",
        Warm:
          "Hi Claire, hope Q4 is wrapping up cleanly for the portfolio. Your post last week on detention fees quietly eroding logistics margins resonated with what our retail and freight COOs are fighting right now. We wrote up a short benchmark from 12 depots - would love your opinion on what we missed if I send it over.",
        Direct:
          "Claire - your post on logistics margin leakage matches what we see across 12 EU depots right now. We distilled the triage numbers into a 1-page benchmark. Want me to send the PDF for your portfolio ops leads?",
      },
      status: "due",
    },
    {
      id: "warm-david",
      name: "David Park",
      company: "Kestrel Health Systems",
      role: "Director of Operations",
      relationship: "Tier A Prospect",
      daysQuiet: 11,
      play: "Curiosity",
      reason: "11 days quiet after finance pushed back on $18k implementation fee.",
      source: "hubspot:note-kestrel-1204",
      defaultTone: "Concise",
      drafts: {
        Concise:
          "David - we modeled a 24-month option that waives the $18k implementation fee completely and keeps Q1 cash outlay flat for Rachel. Is she still the right final signer alongside you, or should we loop someone else in before Dec 18?",
        Warm:
          "Hi David, following up on your note about keeping Q1 cash outlay flat for finance. We put together a clean 24-month structure that waives the $18k implementation fee so you can clear the budget freeze before year-end. Should we review it together with Rachel later this week?",
        Direct:
          "David - we can waive the $18k onboarding fee on a 24-month term so Q1 cash stays flat. Confirm who holds final sign-off with Rachel so we can send the redline-free order form before Dec 18.",
      },
      status: "due",
    },
  ]

  const snapshot: BrainSnapshot = {
    mode: "demo",
    brainDir: null,
    layout: 4,
    company: "Northstar Telemetry",
    oneLiner:
      "Real-time operational telemetry and exception alerts for mid-market retail, logistics, and manufacturing teams.",
    owner: "Ashish Soni",
    updatedAt: "2026-12-15T09:30:00Z",
    llmProvider: detectLlmProvider(),
    counts: {
      contexts: 14,
      entities: 38,
      memories: 214,
      baseDocs: baseDocs.length,
      pendingApprovals: approvals.filter((a) => a.status === "pending").length,
      openQuestions: questions.filter((q) => q.status === "open").length,
      dueWorkflows: workflowSteps.filter((w) => w.status === "due").length,
      dueFollowUps: warmQueue.filter((w) => w.status === "due").length,
    },
    approvals,
    questions,
    workflowSteps,
    accounts,
    deals,
    economics,
    baseDocs,
    warmQueue,
    recentActivity: [
      {
        id: "act-1",
        text: "Synced Gong transcript for Acme Retail (Anna Lind)",
        at: "2026-12-14",
      },
      {
        id: "act-2",
        text: "Flagged 19-day security stall on Bergstrom Industrial ($220k ARR)",
        at: "2026-12-13",
      },
      {
        id: "act-3",
        text: "Prepared 4 Voice-grounded Warm Network follow-up drafts",
        at: "2026-12-15",
      },
    ],
  }

  return snapshot
}

export function detectLlmProvider(): BrainSnapshot["llmProvider"] {
  const raw = (process.env.PROVIDER_PRIORITY || "").trim()
  const order = raw
    ? [
        ...raw.split(",").map((s) => s.trim().toLowerCase()),
        "openui-gateway",
        "nebius",
        "openai",
      ]
    : ["openui-gateway", "nebius", "openai"]
  for (const name of order) {
    if ((name === "openui-gateway" || name === "thesys" || name === "gateway") && process.env.THESYS_API_KEY?.trim()) {
      return "openui-gateway"
    }
    if ((name === "nebius" || name === "nebius-token-factory") && process.env.NEBIUS_API_KEY?.trim()) {
      return "nebius"
    }
    if (name === "openai" && process.env.OPENAI_API_KEY?.trim()) {
      return "openai"
    }
  }
  return "demo"
}

export function recomputeCounts(snapshot: BrainSnapshot): BrainSnapshot {
  return {
    ...snapshot,
    llmProvider: detectLlmProvider(),
    counts: {
      ...snapshot.counts,
      baseDocs: snapshot.baseDocs.length,
      pendingApprovals: snapshot.approvals.filter((a) => a.status === "pending").length,
      openQuestions: snapshot.questions.filter((q) => q.status === "open").length,
      dueWorkflows: snapshot.workflowSteps.filter((w) => w.status === "due").length,
      dueFollowUps: snapshot.warmQueue.filter((w) => w.status === "due").length,
    },
  }
}

const globalStore = globalThis as unknown as {
  __gtmBrainDemoSnapshot?: BrainSnapshot
}

export function getDemoBrainState(): BrainSnapshot {
  if (!globalStore.__gtmBrainDemoSnapshot) {
    globalStore.__gtmBrainDemoSnapshot = createInitialDemoSnapshot()
  }
  return recomputeCounts(structuredClone(globalStore.__gtmBrainDemoSnapshot))
}

export function resetDemoBrainState(): BrainSnapshot {
  globalStore.__gtmBrainDemoSnapshot = createInitialDemoSnapshot()
  return getDemoBrainState()
}

export function applyDemoAction(action: BrainActionRequest): {
  message: string
  snapshot: BrainSnapshot
} {
  if (!globalStore.__gtmBrainDemoSnapshot) {
    globalStore.__gtmBrainDemoSnapshot = createInitialDemoSnapshot()
  }
  const state = globalStore.__gtmBrainDemoSnapshot
  const today = new Date().toISOString().slice(0, 10)
  const nowIso = new Date().toISOString()

  switch (action.type) {
    case "reset_demo": {
      const fresh = resetDemoBrainState()
      return { message: "Demo Brain reset to initial snapshot.", snapshot: fresh }
    }
    case "approve_memory": {
      const item = state.approvals.find((a) => a.id === action.id)
      if (!item) {
        return { message: `Approval ${action.id} not found.`, snapshot: getDemoBrainState() }
      }
      item.status = "approved"
      state.counts.memories += 1
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `Approved memory: ${item.title}`,
        at: today,
      })
      return {
        message: `Approved and saved to ${item.context}.`,
        snapshot: getDemoBrainState(),
      }
    }
    case "defer_memory": {
      const item = state.approvals.find((a) => a.id === action.id)
      if (!item) {
        return { message: `Approval ${action.id} not found.`, snapshot: getDemoBrainState() }
      }
      item.status = "deferred"
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `Deferred proposed memory: ${item.title}`,
        at: today,
      })
      return {
        message: `Deferred proposed memory from ${item.sourceLabel}.`,
        snapshot: getDemoBrainState(),
      }
    }
    case "reject_memory": {
      const item = state.approvals.find((a) => a.id === action.id)
      if (!item) {
        return { message: `Approval ${action.id} not found.`, snapshot: getDemoBrainState() }
      }
      item.status = "rejected"
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `Rejected proposed memory: ${item.title}`,
        at: today,
      })
      return {
        message: `Rejected proposed memory from ${item.sourceLabel}.`,
        snapshot: getDemoBrainState(),
      }
    }
    case "answer_question": {
      const q = state.questions.find((item) => item.id === action.id)
      if (!q) {
        return { message: `Question ${action.id} not found.`, snapshot: getDemoBrainState() }
      }
      const trimmed = action.answer.trim()
      if (!trimmed) {
        return { message: "Answer cannot be empty.", snapshot: getDemoBrainState() }
      }
      q.status = "answered"
      q.answer = trimmed
      q.answeredAt = today
      state.counts.memories += 1
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `Answered open question on ${q.entity}`,
        at: today,
      })
      return {
        message: `Saved answer to ${q.context} (retracted ${q.id}).`,
        snapshot: getDemoBrainState(),
      }
    }
    case "complete_workflow_step": {
      const step = state.workflowSteps.find((w) => w.id === action.id)
      if (!step) {
        return { message: `Workflow step ${action.id} not found.`, snapshot: getDemoBrainState() }
      }
      step.status = step.status === "done" ? "due" : "done"
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `${step.status === "done" ? "Completed" : "Reopened"} step: ${step.title}`,
        at: today,
      })
      return {
        message:
          step.status === "done"
            ? `Marked "${step.title}" complete.`
            : `Reopened "${step.title}".`,
        snapshot: getDemoBrainState(),
      }
    }
    case "save_base_doc": {
      const doc = state.baseDocs.find((d) => d.slug === action.slug)
      if (!doc) {
        return { message: `Document ${action.slug} not found.`, snapshot: getDemoBrainState() }
      }
      doc.content = action.content
      doc.updatedAt = today
      doc.status = "approved"
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `Saved base document: ${doc.title} (${doc.filePath})`,
        at: today,
      })
      return {
        message: `Saved ${doc.title} to ${doc.filePath}.`,
        snapshot: getDemoBrainState(),
      }
    }
    case "mark_followup_sent": {
      const contact = state.warmQueue.find((c) => c.id === action.id)
      if (!contact) {
        return { message: `Contact ${action.id} not found.`, snapshot: getDemoBrainState() }
      }
      contact.status = "sent"
      contact.sentAt = today
      contact.drafts[action.tone as FollowUpTone] = action.message
      state.counts.memories += 1
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `Logged Warm Network follow-up to ${contact.name} (${contact.company})`,
        at: today,
      })
      return {
        message: `Marked follow-up to ${contact.name} sent and recorded in brain memory.`,
        snapshot: getDemoBrainState(),
      }
    }
    case "log_account_next_step": {
      const acct = state.accounts.find((a) => a.id === action.accountId)
      if (!acct) {
        return { message: `Account ${action.accountId} not found.`, snapshot: getDemoBrainState() }
      }
      state.workflowSteps.unshift({
        id: `wf-${Date.now()}`,
        title: action.step,
        workflow: "Account action",
        account: acct.name,
        owner: acct.owner,
        dueDate: today,
        status: "due",
      })
      state.counts.memories += 1
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `Queued next step for ${acct.name}: ${action.step}`,
        at: today,
      })
      return {
        message: `Added next step to Waiting on me for ${acct.name}.`,
        snapshot: getDemoBrainState(),
      }
    }
    case "log_deal_intervention": {
      const deal = state.deals.find((d) => d.id === action.dealId)
      if (!deal) {
        return { message: `Deal ${action.dealId} not found.`, snapshot: getDemoBrainState() }
      }
      deal.interventionLogged = `${action.action} (${today})`
      deal.healthScore = Math.min(95, deal.healthScore + 8)
      if (deal.risk === "high") deal.risk = "medium"
      state.counts.memories += 1
      state.updatedAt = nowIso
      state.recentActivity.unshift({
        id: `act-${Date.now()}`,
        text: `Logged deal intervention on ${deal.account}: ${action.action}`,
        at: today,
      })
      return {
        message: `Intervention logged for ${deal.account} and saved to brain memory.`,
        snapshot: getDemoBrainState(),
      }
    }
  }
}
