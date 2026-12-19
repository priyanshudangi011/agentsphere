"""Generate the AgentSphere assessment evidence and submission PDF."""
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

HERE = Path(__file__).resolve().parent
ASSESSMENTS = [
    ("AI SaaS frontend", "PARTIAL", "Role-aware dashboards, workflow editor, knowledge and playground routes build. Five-role browser evidence is pending."),
    ("AI platform backend", "PARTIAL", "Authenticated tenant APIs and persisted executions are implemented. Complete workflow and background recovery evidence is pending."),
    ("AI data architecture", "PARTIAL", "Versioned Prisma migration and PostgreSQL pgvector retrieval. Isolated database and Redis reported healthy."),
    ("AI platform security", "PARTIAL", "Tenant and document ACL regression coverage. API-key scope enforcement and full security verification are pending."),
    ("Python document pipeline", "PARTIAL", "Extractors support PDF, DOCX and text formats. Multipart TXT ingestion was verified against PostgreSQL."),
    ("FastAPI model gateway", "PARTIAL", "Playground calls the configured gateway from the API. Gateway inference and failure recovery require integration verification."),
    ("Agent orchestration engine", "PARTIAL", "Version snapshots and checkpoints exist. Restart, cancellation and approval-effect verification are pending."),
    ("AI provider integrations", "PARTIAL", "Gateway mock and Ollama adapters exist. Genuine inference has not been verified."),
    ("Docker AI infrastructure", "PARTIAL", "PostgreSQL and Redis containers are healthy. Compose currently defines those two services only."),
    ("Git and prompt version governance", "PARTIAL", "Repository and version history exist. Independent review and prompt governance evidence are pending."),
    ("AI CI/CD and evaluations", "PARTIAL", "Baseline hosted CI run 50503371893 passed. Full evaluations and deployment evidence are pending."),
    ("AI safety and reliability testing", "PARTIAL", "PostgreSQL ACL and concurrent reservation tests pass. Recovery, replay and incident scenarios remain open."),
    ("AI API documentation", "PARTIAL", "OpenAPI endpoint exists. Full route and request coverage is pending."),
    ("AI SaaS deployment", "BLOCKED", "A public HTTPS deployment and free hosting allocation have not been verified."),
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
    proof = "API and web production builds passed locally. Seven API tests passed across three files."
    notes = "Public URL, application screenshots and genuine inference evidence are pending."
    story = [Paragraph("AgentSphere", styles["Title"]),
             Paragraph("Submission evidence | Priyanshu Dangi", styles["Heading2"]),
             Paragraph(intro, styles["BodyText"]),
             Paragraph(proof, styles["BodyText"]),
             Paragraph(notes, styles["BodyText"]),
             Paragraph(f'<link href="{repository}" color="#244bcc">GitHub repository</link>', styles["BodyText"]),
             Spacer(1, 12)]
    markdown = ["# AgentSphere assessment evidence", "", intro, "", proof, "", notes, "",
                "| Assessment | Status | Evidence |", "|---|---|---|"]
    for number, (title, status, evidence) in enumerate(ASSESSMENTS, 1):
        heading = f"{number:02} {title}"
        markdown.append(f"| {heading} | {status} | {evidence} |")
        story.extend([Paragraph(heading, styles["Heading3"]),
                      Paragraph(f"<b>{status}</b> &nbsp; {evidence}", styles["BodyText"])])
    (HERE / "assessment-evidence.md").write_text("\n".join(markdown) + "\n", encoding="utf-8")
    SimpleDocTemplate(str(HERE / "AgentSphere_Submission_Priyanshu_Dangi.pdf"),
                      title="AgentSphere submission evidence", author="Priyanshu Dangi").build(story)


if __name__ == "__main__":
    main()
