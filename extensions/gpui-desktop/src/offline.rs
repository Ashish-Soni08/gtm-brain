use serde_json::json;

/// Studio identifiers shared with `frontend/openui/lib/types.ts` (`WorkspaceStudioId`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StudioKind {
    WaitingOnMe,
    AccountBrief,
    DealHealth,
    BaseDocs,
    WarmNetwork,
}

impl StudioKind {
    pub const ALL: &'static [StudioKind] = &[
        StudioKind::WaitingOnMe,
        StudioKind::AccountBrief,
        StudioKind::DealHealth,
        StudioKind::BaseDocs,
        StudioKind::WarmNetwork,
    ];

    pub fn api_id(self) -> &'static str {
        match self {
            Self::WaitingOnMe => "waiting-on-me",
            Self::AccountBrief => "account-brief",
            Self::DealHealth => "deal-health",
            Self::BaseDocs => "base-docs",
            Self::WarmNetwork => "warm-network",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::WaitingOnMe => "Waiting on Me",
            Self::AccountBrief => "Account Brief",
            Self::DealHealth => "Deal Health",
            Self::BaseDocs => "Base Docs",
            Self::WarmNetwork => "Warm Network",
        }
    }

    pub fn default_prompt(self) -> &'static str {
        match self {
            Self::WaitingOnMe => "What is waiting on me?",
            Self::AccountBrief => "Show account brief for Acme Retail",
            Self::DealHealth => "Review Q4 deal health and pipeline risk",
            Self::BaseDocs => "Review our base documents and strategy.md",
            Self::WarmNetwork => "Show today's warm network follow-up queue",
        }
    }

    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "waiting" | "waiting-on-me" | "inbox" => Some(Self::WaitingOnMe),
            "account" | "account-brief" | "brief" => Some(Self::AccountBrief),
            "deals" | "deal-health" | "cockpit" | "pipeline" => Some(Self::DealHealth),
            "docs" | "base-docs" | "workshop" | "strategy" => Some(Self::BaseDocs),
            "warm" | "warm-network" | "network" | "queue" => Some(Self::WarmNetwork),
            _ => None,
        }
    }
}

/// Zero-setup offline Northstar Telemetry OpenUI Lang programs matching the exact
/// `frontend/openui/lib/openui-programs.ts` signatures so `--offline` renders immediately.
pub fn offline_program(studio: StudioKind) -> String {
    match studio {
        StudioKind::WaitingOnMe => {
            let approvals = json!([
                {
                    "id": "apr-acme-pilot",
                    "title": "Acme Retail wants a paid 60-day pilot starting March 9",
                    "summary": "Anna Lind confirmed $24k pilot sign-off ahead of $148k ARR annual rollout.",
                    "context": "pipeline/acme-retail",
                    "entity": "Acme Retail",
                    "proposedBy": "Codex sync",
                    "source": "gong:call-2026-12-11-acme",
                    "sourceLabel": "Gong call · Dec 11",
                    "createdAt": "2026-12-11",
                    "status": "pending"
                },
                {
                    "id": "apr-bergstrom-eu",
                    "title": "Bergstrom Industrial requires Frankfurt EU data residency in DPA",
                    "summary": "InfoSec lead Lars Lindqvist flagged SOC2 Type II + EU-only event storage as hard gate.",
                    "context": "security/bergstrom-industrial",
                    "entity": "Bergstrom Industrial",
                    "proposedBy": "Codex sync",
                    "source": "gmail:thread-88412",
                    "sourceLabel": "Gmail thread · Dec 12",
                    "createdAt": "2026-12-12",
                    "status": "pending"
                },
                {
                    "id": "apr-pricing-impl",
                    "title": "Waive onboarding fee on 24-month annual prepay",
                    "summary": "Buyers trade multi-year commitment for $0 implementation fee across Q4 reviews.",
                    "context": "commercial/pricing",
                    "entity": "Northstar Telemetry",
                    "proposedBy": "GTM advisor",
                    "source": "hubspot:deal-review-q4",
                    "sourceLabel": "HubSpot Q4 review · Dec 13",
                    "createdAt": "2026-12-13",
                    "status": "pending"
                }
            ]);
            let questions = json!([
                {
                    "id": "q-acme-cfo",
                    "question": "Did Henrik Solberg (CFO, Acme Retail) approve moving pilot start from March 9 to March 2?",
                    "context": "pipeline/acme-retail",
                    "entity": "Acme Retail",
                    "askedBy": "Memory compiler",
                    "askedAt": "2026-12-12",
                    "source": "slack:#deal-acme-retail",
                    "status": "open"
                },
                {
                    "id": "q-kestrel-champion",
                    "question": "Who owns final procurement sign-off at Kestrel Health now that VP RevOps moved to advisor?",
                    "context": "pipeline/kestrel-health",
                    "entity": "Kestrel Health Systems",
                    "askedBy": "Deal health check",
                    "askedAt": "2026-12-13",
                    "source": "hubspot:deal-614",
                    "status": "open"
                }
            ]);
            let steps = json!([
                {
                    "id": "wf-1",
                    "title": "Send SOC2 Type II bridge letter + EU residency architecture note",
                    "workflow": "Enterprise security unblock",
                    "account": "Bergstrom Industrial",
                    "owner": "Ashish Soni",
                    "dueDate": "2026-12-15",
                    "status": "due"
                },
                {
                    "id": "wf-2",
                    "title": "Share mutual action plan with Anna Lind ahead of CFO review",
                    "workflow": "Pilot-to-annual conversion",
                    "account": "Acme Retail",
                    "owner": "Ashish Soni",
                    "dueDate": "2026-12-16",
                    "status": "due"
                }
            ]);
            format!(
                "board = WaitingOnMeBoard(\"What is waiting on me\", \"3 memory approvals, 2 open questions, and 2 due workflow steps across Northstar Telemetry.\", {approvals}, {questions}, {steps})\nroot = Col([board], 16)"
            )
        }
        StudioKind::AccountBrief => {
            let accounts = json!([
                {
                    "id": "acme-retail",
                    "name": "Acme Retail",
                    "domain": "acmeretail.com",
                    "segment": "Mid-Market Retail Ops",
                    "arr": 148000,
                    "stage": "Negotiation",
                    "healthScore": 78,
                    "risk": "medium",
                    "owner": "Ashish Soni",
                    "closeDate": "2026-12-29",
                    "daysSinceLastTouch": 3,
                    "summary": "Replacing brittle homegrown ETL scripts across 14 distribution centers. Strong champion in Anna Lind; CFO Henrik Solberg wants clear 60-day pilot exit criteria.",
                    "buyingCommittee": [
                        {"id": "bc-anna", "name": "Anna Lind", "role": "VP Operations", "stance": "Champion", "lastTouch": "2026-12-12", "note": "Driving business case; wants pilot live in March."},
                        {"id": "bc-henrik", "name": "Henrik Solberg", "role": "CFO", "stance": "Evaluator", "lastTouch": "2026-12-09", "note": "Focused on 9-month payback and clean annual uplift cap."},
                        {"id": "bc-priya", "name": "Priya Nair", "role": "Head of InfoSec", "stance": "Neutral", "lastTouch": "2026-12-10", "note": "Reviewing SSO/SCIM checklist; no critical blockers."}
                    ],
                    "quotes": [
                        {"id": "qt-1", "speaker": "Anna Lind", "role": "VP Operations", "quote": "If we cut fulfillment exception triage from 45 minutes to under 5 minutes in two depots, Henrik signs the full rollout the same week.", "date": "2026-12-11", "source": "gong:call-2026-12-11-acme", "sourceType": "call"},
                        {"id": "qt-2", "speaker": "Henrik Solberg", "role": "CFO", "quote": "Keep the pilot fee creditable toward year one and cap annual uplift at 5% so legal does not reopen the redline.", "date": "2026-12-09", "source": "gmail:thread-acme-cfo", "sourceType": "email"}
                    ],
                    "objections": [
                        "CFO wants explicit 60-day pilot opt-out clause and creditable pilot fee.",
                        "InfoSec requested written confirmation of 90-day raw event purge schedule."
                    ],
                    "nextSteps": [
                        "Send 1-page Mutual Action Plan with pilot KPI threshold to Anna Lind",
                        "Schedule 15-minute CFO commercial sign-off call"
                    ]
                },
                {
                    "id": "bergstrom-industrial",
                    "name": "Bergstrom Industrial",
                    "domain": "bergstrom-ind.de",
                    "segment": "Enterprise Manufacturing",
                    "arr": 220000,
                    "stage": "Security Review",
                    "healthScore": 44,
                    "risk": "high",
                    "owner": "Ashish Soni",
                    "closeDate": "2027-01-15",
                    "daysSinceLastTouch": 19,
                    "summary": "Largest open Q4/Q1 enterprise deal. Technical POV scored 9.2/10, stalled 19 days inside EU InfoSec & procurement.",
                    "buyingCommittee": [
                        {"id": "bc-dieter", "name": "Dieter Vogel", "role": "VP Plant Engineering", "stance": "Champion", "lastTouch": "2026-11-26", "note": "Loved anomaly alerts during November sandbox trial."},
                        {"id": "bc-lars", "name": "Lars Lindqvist", "role": "Director of InfoSec", "stance": "Blocker", "lastTouch": "2026-12-12", "note": "Holding sign-off until Frankfurt EU residency addendum is executed."}
                    ],
                    "quotes": [
                        {"id": "qt-berg-1", "speaker": "Lars Lindqvist", "role": "Director of InfoSec", "quote": "No telemetry payload from our Stuttgart lines can traverse US-East, even transiently.", "date": "2026-12-12", "source": "gmail:thread-88412", "sourceType": "email"}
                    ],
                    "objections": ["Hard compliance gate on Frankfurt-only data residency in DPA."],
                    "nextSteps": ["Send signed EU data residency addendum + SOC2 bridge letter to Lars"]
                }
            ]);
            format!(
                "studio = AccountBriefStudio(\"acme-retail\", {accounts})\nroot = Col([studio], 16)"
            )
        }
        StudioKind::DealHealth => {
            let deals = json!([
                {"id": "d-berg", "account": "Bergstrom Industrial", "stage": "Security Review", "arr": 220000, "healthScore": 44, "risk": "high", "stalledDays": 19, "owner": "Ashish Soni", "closeDate": "2027-01-15", "riskReason": "EU Frankfurt DPA residency blocker", "recommendedAction": "Send signed EU residency addendum + pull Dieter into joint call"},
                {"id": "d-kestrel", "account": "Kestrel Health Systems", "stage": "Procurement", "arr": 185000, "healthScore": 58, "risk": "high", "stalledDays": 12, "owner": "Elena Rostova", "closeDate": "2026-12-30", "riskReason": "VP RevOps transitioned to advisor", "recommendedAction": "Confirm new economic buyer & offer $0 impl on 24m prepay"},
                {"id": "d-acme", "account": "Acme Retail", "stage": "Negotiation", "arr": 148000, "healthScore": 78, "risk": "medium", "stalledDays": 3, "owner": "Ashish Soni", "closeDate": "2026-12-29", "riskReason": "CFO pilot exit criteria review", "recommendedAction": "Lock 60-day creditable pilot MAP with Anna Lind"},
                {"id": "d-nw", "account": "Northwind Logistics", "stage": "Discovery", "arr": 96000, "healthScore": 86, "risk": "low", "stalledDays": 2, "owner": "Elena Rostova", "closeDate": "2027-01-28", "riskReason": "Healthy inbound champion", "recommendedAction": "Run live CSV replay demo for COO Marta Kowalski"}
            ]);
            let economics = json!([
                {"quarter": "Q1", "segment": "Blended", "pipelineArr": 380000, "cacPaybackMonths": 11.4, "ltvToCac": 3.8, "winRatePct": 26},
                {"quarter": "Q2", "segment": "Blended", "pipelineArr": 470000, "cacPaybackMonths": 10.2, "ltvToCac": 4.3, "winRatePct": 29},
                {"quarter": "Q3", "segment": "Blended", "pipelineArr": 560000, "cacPaybackMonths": 9.3, "ltvToCac": 4.7, "winRatePct": 31},
                {"quarter": "Q4", "segment": "Blended", "pipelineArr": 649000, "cacPaybackMonths": 8.6, "ltvToCac": 5.1, "winRatePct": 33}
            ]);
            format!(
                "cockpit = DealHealthCockpit(\"Q4 Deal Health & Pipeline Risk\", {deals}, {economics}, \"all\")\nroot = Col([cockpit], 16)"
            )
        }
        StudioKind::BaseDocs => {
            let docs = json!([
                {"slug": "strategy", "title": "GTM Strategy", "filePath": "base/strategy.md", "appliesTo": ["Executive", "Sales", "CS"], "status": "approved", "updatedAt": "2026-12-10", "updatedBy": "Ashish Soni", "summary": "Win mid-market and enterprise operations teams replacing brittle ETL telemetry scripts via fast 60-day paid pilots.", "content": "# GTM Strategy\n\n- Land via 60-day paid pilots ($24k creditable toward Year 1).\n- Lead with live CSV replay demos instead of 6-week custom POCs.\n- Maintain < 9 month CAC payback and > 5x LTV:CAC."},
                {"slug": "icp", "title": "Ideal Customer Profile", "filePath": "base/icp.md", "appliesTo": ["SDR", "AE"], "status": "approved", "updatedAt": "2026-12-08", "updatedBy": "Elena Rostova", "summary": "Multi-site logistics, manufacturing, and retail operations with 5+ warehouses and $100k–$300k ACV.", "content": "# ICP\n\n- Champions: VP Operations, VP Plant Engineering, COO.\n- Signals: high exception-triage latency, brittle ETL pipelines."},
                {"slug": "voice", "title": "Brand & Outreach Voice", "filePath": "base/voice.md", "appliesTo": ["All GTM"], "status": "approved", "updatedAt": "2026-12-12", "updatedBy": "Ashish Soni", "summary": "Direct, concrete, peer-to-peer messages under 90 words with one specific question.", "content": "# Voice Guide\n\n- No fluff or exclamation marks.\n- Cite one concrete customer metric or dated call quote."}
            ]);
            format!("workshop = BaseDocWorkshop(\"strategy\", {docs})\nroot = Col([workshop], 16)")
        }
        StudioKind::WarmNetwork => {
            let queue = json!([
                {
                    "id": "wq-anna",
                    "name": "Anna Lind",
                    "company": "Acme Retail",
                    "role": "VP Operations",
                    "relationship": "Tier A Prospect",
                    "daysQuiet": 3,
                    "play": "Pilot MAP confirmation",
                    "reason": "Confirm March 2 start option before CFO review.",
                    "source": "gong:call-2026-12-11-acme",
                    "defaultTone": "Concise",
                    "drafts": {
                        "Concise": "Anna - attached the 1-page Mutual Action Plan with the 5-minute triage KPI for Depots 1 & 2. Does Thursday 10am work for a 15-min review with Henrik?",
                        "Warm": "Hi Anna, great speaking Tuesday! I put together the 1-page Mutual Action Plan covering the two-depot pilot and creditable fee terms Henrik asked for. Would Thursday morning work to walk through it together?",
                        "Direct": "Anna, 1-page pilot MAP attached (60-day creditable fee, 5% cap). Confirm Thursday 10am with Henrik so we lock March 2 kickoff."
                    },
                    "status": "due"
                },
                {
                    "id": "wq-dieter",
                    "name": "Dieter Vogel",
                    "company": "Bergstrom Industrial",
                    "role": "VP Plant Engineering",
                    "relationship": "Tier A Prospect",
                    "daysQuiet": 19,
                    "play": "Security unblock & executive re-engagement",
                    "reason": "19 days quiet while EU residency DPA was in review.",
                    "source": "gmail:thread-88412",
                    "defaultTone": "Direct",
                    "drafts": {
                        "Concise": "Dieter - we finalized the Frankfurt-only data residency addendum for Lars. Ready for a 15-min joint close call with Katrin next week?",
                        "Warm": "Hi Dieter, hope the Stuttgart rollout prep is going well. We just signed off on the Frankfurt EU residency addendum Lars requested - would love to reconnect briefly and align on Q1 deployment.",
                        "Direct": "Dieter, Frankfurt EU residency addendum + SOC2 bridge letter are ready for Lars today. Can you pull Katrin into a 15-min sign-off call Tuesday?"
                    },
                    "status": "due"
                }
            ]);
            format!(
                "queue = WarmNetworkQueue(\"Today's Warm Network Queue\", \"Direct, concrete, peer-to-peer follow-ups under 90 words with one specific question.\", {queue}, \"Concise\")\nroot = Col([queue], 16)"
            )
        }
    }
}
