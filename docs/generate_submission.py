"""Generate the AgentSphere assessment evidence and submission PDF."""
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Image, KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer

HERE = Path(__file__).resolve().parent
ASSESSMENTS = [
    ("AI SaaS frontend", "PARTIAL", "Five real evaluator roles passed 44 navigation checks in public Chromium. The dashboard shows recorded activity, usage, agent roster and approvals. Catalogs expose authorized workflows, membership, integrations and audit events."),
    ("AI platform backend", "PARTIAL", "Authenticated tenant APIs and persisted executions are implemented. Complete workflow and background recovery evidence is pending."),
    ("AI data architecture", "PARTIAL", "Versioned Prisma migration and PostgreSQL pgvector retrieval. Isolated database and Redis reported healthy."),
    ("AI platform security", "PARTIAL", "Verified tenant and document ACLs plus API-key scope, tenant, expiry and revocation checks."),
    ("Python document pipeline", "PARTIAL", "Real PDF, DOCX and TXT multipart uploads were indexed and retrieved through PostgreSQL."),
    ("FastAPI model gateway", "PARTIAL", "Authenticated mock generation and history persistence verified against FastAPI. Gateway failure returned 503 and preserved history."),
    ("Agent orchestration engine", "PARTIAL", "Chromium verified a workflow pause, human approval, a persisted sandbox ticket and completion. Approval replay was rejected. Worker restart and general provider-backed tool execution remain pending."),
    ("AI provider integrations", "PARTIAL", "Gateway mock and Ollama adapters exist. Genuine inference has not been verified."),
    ("Docker AI infrastructure", "PARTIAL", "Six Compose services started. The frontend returned HTTP 200, API readiness passed, and encrypted restore matched source row counts."),
    ("Git and prompt version governance", "PARTIAL", "Repository and version history exist. Independent review and prompt governance evidence are pending."),
    ("AI CI/CD and evaluations", "PARTIAL", "Hosted CI run 50505140934 passed with five Playwright role journeys. Full evaluations and deployment evidence are pending."),
    ("AI safety and reliability testing", "PARTIAL", "PostgreSQL ACL, concurrent reservations, Redis stalled-job recovery and sandbox approval replay checks pass. Full outbox and crash recovery drills remain open."),
    ("AI API documentation", "PARTIAL", "OpenAPI enumerates core tenant operations with path parameters and bearer authorization metadata. Full payload schemas and examples are pending."),
    ("AI SaaS deployment", "PARTIAL", "The temporary HTTPS evaluator uses a dedicated synthetic PostgreSQL database and bounded sandbox actions. Existing projects occupy the confirmed Render workspace's free database and Redis slots."),
    ("AI incident simulation", "PARTIAL", "Cross-tenant denial is covered by automated testing. Incident drills and recovery evidence are pending."),
]


def main():
    styles = getSampleStyleSheet()
    styles["Title"].textColor = colors.HexColor("#19285a")
    repository = "https://github.com/priyanshudangi011/agentsphere"
    intro = (
        "Next.js calls the Express API for tenant-scoped operations. PostgreSQL stores workflow "
        "snapshots, chat messages and pgvector embeddings. Redis supports BullMQ. The Python "
        "pipeline extracts documents, and FastAPI serves model requests."
    )
    proof = ("Twelve API tests and ten standard Playwright tests passed locally. Public Chromium verified five roles "
             "and bounded owner actions: creating an agent, publishing and running a workflow, approving a sandbox "
             "ticket, uploading and searching synthetic text, and receiving a cited mock reply. Key issuance and foreign tenant access were denied.")
    demo = "https://cheers-playing-breaking-functional.trycloudflare.com"
    notes = ("The temporary public evaluator exercises bounded sandbox actions using independent database "
             "credentials, real backend RBAC and the labelled mock gateway. Permanent hosting, general "
             "outbox recovery and genuine inference remain pending.")
    story = [Paragraph("AgentSphere", styles["Title"]),
             Paragraph("Submission evidence | Priyanshu Dangi", styles["Heading2"]),
             Paragraph(intro, styles["BodyText"]),
             Paragraph(proof, styles["BodyText"]),
             Paragraph(notes, styles["BodyText"]),
             Paragraph(f'<link href="{demo}/demo" color="#244bcc">Evaluator role picker</link> | <link href="{demo}/home" color="#244bcc">Website</link> | <link href="{demo}/readyz" color="#244bcc">API readiness</link> | <link href="{demo}/api/v1/openapi.json" color="#244bcc">OpenAPI</link>', styles["BodyText"]),
             Paragraph(f'<link href="{repository}" color="#244bcc">GitHub repository</link>', styles["BodyText"]),
             Spacer(1, 12)]
    markdown = ["# AgentSphere assessment evidence", "", intro, "", proof, "", notes, "",
                f"[Temporary demo]({demo}) · [API readiness]({demo}/readyz)", "",
                "| Assessment | Status | Evidence |", "|---|---|---|"]
    for number, (title, status, evidence) in enumerate(ASSESSMENTS, 1):
        heading = f"{number:02} {title}"
        markdown.append(f"| {heading} | {status} | {evidence} |")
        story.append(KeepTogether([Paragraph(heading, styles["Heading3"]),
                                   Paragraph(f"<b>{status}</b> &nbsp; {evidence}", styles["BodyText"])]))
    screenshots = sorted((HERE / "screenshots").glob("roles-*/dashboard.png"))
    if screenshots:
        story.extend([PageBreak(), Paragraph("Hosted browser evidence", styles["Title"])])
        markdown.extend(["", "## Hosted browser evidence", "", "Captured during CI run 50505140934.", ""])
    for screenshot in screenshots:
        title = screenshot.parent.name.removeprefix("roles-").replace("-", " ")
        markdown.append(f"- [{title}]({screenshot.relative_to(HERE).as_posix()})")
        picture = Image(str(screenshot), width=450, height=290, kind="proportional")
        story.append(KeepTogether([Paragraph(title, styles["Heading3"]), picture, Spacer(1, 8)]))
    public_demo = HERE / "screenshots/public-demo/dashboard.png"
    if public_demo.is_file():
        story.append(KeepTogether([Paragraph("Public HTTPS demo dashboard", styles["Heading3"]),
                                  Image(str(public_demo), width=450, height=290, kind="proportional")]))
        markdown.append("- [Public HTTPS demo dashboard](screenshots/public-demo/dashboard.png)")
    redesign = sorted((HERE / "screenshots/redesign").glob("*.png"))
    if redesign:
        story.extend([PageBreak(), Paragraph("Frontend redesign", styles["Title"])])
        markdown.extend(["", "## Frontend redesign screenshots", ""])
    for screenshot in redesign:
        label = screenshot.stem.replace("-", " ").capitalize()
        markdown.append(f"- [{label}]({screenshot.relative_to(HERE).as_posix()})")
        story.append(KeepTogether([Paragraph(label, styles["Heading3"]),
                                  Image(str(screenshot), width=450, height=450, kind="proportional")]))
    current = sorted((HERE / "screenshots/current").glob("*.png"))
    if current:
        story.extend([PageBreak(), Paragraph("Current Chromium verification", styles["Title"])])
        markdown.extend(["", "## Current Chromium verification", ""])
    for screenshot in current:
        label = screenshot.stem.replace("-", " ").capitalize()
        markdown.append(f"- [{label}]({screenshot.relative_to(HERE).as_posix()})")
        story.append(KeepTogether([Paragraph(label, styles["Heading3"]),
                                  Image(str(screenshot), width=450, height=300, kind="proportional")]))
    evaluator = sorted((HERE / "screenshots/evaluator").glob("*.png"))
    if evaluator:
        story.extend([PageBreak(), Paragraph("Public evaluator workspace", styles["Title"])])
        markdown.extend(["", "## Public evaluator screenshots", ""])
    for screenshot in evaluator:
        role_titles = {"role-0": "Organization owner", "role-1": "AI builder", "role-2": "Workflow operator",
                       "role-3": "Auditor", "role-4": "Platform administrator"}
        label = role_titles.get(screenshot.stem, screenshot.stem.replace("-", " ").capitalize())
        markdown.append(f"- [{label}]({screenshot.relative_to(HERE).as_posix()})")
        story.append(KeepTogether([Paragraph(label, styles["Heading3"]),
                                  Image(str(screenshot), width=450, height=300, kind="proportional")]))
    (HERE / "assessment-evidence.md").write_text("\n".join(markdown) + "\n", encoding="utf-8")
    SimpleDocTemplate(str(HERE / "AgentSphere_Submission_Priyanshu_Dangi.pdf"),
                      title="AgentSphere submission evidence", author="Priyanshu Dangi").build(story)


if __name__ == "__main__":
    main()
