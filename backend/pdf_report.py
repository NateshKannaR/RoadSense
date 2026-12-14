"""Pure-Python multi-page PDF engineering report generator (zero external C/PDF deps)."""

import textwrap


def _ascii(text):
    return (
        str(text)
        .replace("₹", "INR ")
        .replace("·", "-")
        .replace("→", "->")
        .replace("—", "-")
        .replace("–", "-")
        .replace("−", "-")
        .replace("×", "x")
        .encode("latin-1", "replace")
        .decode("latin-1")
    )


def _pdf_escape(text):
    return (
        _ascii(text)
        .replace("\\", "\\\\")
        .replace("(", "\\(")
        .replace(")", "\\)")
    )


class _PDFCanvas:
    def __init__(self):
        self.pages = []
        self.cmds = []
        self.y = 770.0
        self.margin = 48.0
        self.width = 595.0
        self.height = 842.0
        self.new_page(first=True)

    def new_page(self, first=False):
        if self.cmds:
            self.pages.append("\n".join(self.cmds))
        self.cmds = []
        # Header band
        self.cmds.append("0.07 0.11 0.16 rg 0 806 595 36 re f")
        self.cmds.append("0.40 0.82 0.91 rg 0 804 595 2 re f")
        self.cmds.append("BT /F2 10 Tf 1 1 1 rg 48 820 Td (BENX ROADPATCH - ENGINEERING SAFETY REPORT) Tj ET")
        self.cmds.append(
            f"BT /F1 8 Tf 0.65 0.74 0.82 rg 450 820 Td (Page {len(self.pages) + 1}) Tj ET"
        )
        self.y = 776.0 if not first else 764.0

    def ensure_space(self, needed):
        if self.y - needed < 56:
            self.new_page()

    def heading(self, title, size=13):
        self.ensure_space(28)
        self.y -= 8
        self.cmds.append(
            f"BT /F2 {size} Tf 0.08 0.22 0.34 rg {self.margin:.1f} {self.y:.1f} Td ({_pdf_escape(title)}) Tj ET"
        )
        self.y -= 5
        self.cmds.append(
            f"0.80 0.86 0.91 RG 0.6 w {self.margin:.1f} {self.y:.1f} m {self.width - self.margin:.1f} {self.y:.1f} l S"
        )
        self.y -= 14

    def paragraph(self, text, size=9.5, indent=0, bold=False):
        font = "/F2" if bold else "/F1"
        max_chars = max(40, int((self.width - 2 * self.margin - indent) / (size * 0.50)))
        for raw_line in str(text).split("\n"):
            wrapped = textwrap.wrap(raw_line, width=max_chars) or [""]
            for line in wrapped:
                self.ensure_space(14)
                self.cmds.append(
                    f"BT {font} {size} Tf 0.12 0.16 0.22 rg {self.margin + indent:.1f} {self.y:.1f} Td ({_pdf_escape(line)}) Tj ET"
                )
                self.y -= size * 1.42

    def kpi_strip(self, items):
        self.ensure_space(56)
        box_w = (self.width - 2 * self.margin - 18) / max(1, len(items))
        top = self.y
        for idx, (label, val) in enumerate(items):
            x = self.margin + idx * (box_w + 6)
            self.cmds.append(f"0.95 0.97 0.99 rg {x:.1f} {top - 40:.1f} {box_w:.1f} 40 re f")
            self.cmds.append(f"0.82 0.87 0.92 RG 0.5 w {x:.1f} {top - 40:.1f} {box_w:.1f} 40 re S")
            self.cmds.append(
                f"BT /F1 7.5 Tf 0.38 0.45 0.54 rg {x + 8:.1f} {top - 13:.1f} Td ({_pdf_escape(label)}) Tj ET"
            )
            self.cmds.append(
                f"BT /F2 11 Tf 0.08 0.14 0.22 rg {x + 8:.1f} {top - 30:.1f} Td ({_pdf_escape(val)}) Tj ET"
            )
        self.y -= 54

    def bar_chart(self, title, bars):
        """Draw a simple horizontal bar chart of (label, score_0_100) using vector rectangles."""
        if not bars:
            return
        height = 20 + len(bars) * 16
        self.ensure_space(height + 12)
        self.paragraph(title, size=9.5, bold=True)
        for label, score in bars:
            self.ensure_space(16)
            y = self.y
            self.cmds.append(
                f"BT /F1 8 Tf 0.20 0.25 0.32 rg {self.margin:.1f} {y:.1f} Td ({_pdf_escape(label[:26])}) Tj ET"
            )
            bar_x = self.margin + 145
            max_w = 290.0
            fill_w = max(1.0, min(max_w, (score / 100.0) * max_w))
            color = (
                "0.86 0.26 0.28"
                if score >= 75
                else "0.89 0.55 0.16"
                if score >= 50
                else "0.18 0.64 0.76"
            )
            self.cmds.append(f"0.92 0.94 0.96 rg {bar_x:.1f} {y - 2:.1f} {max_w:.1f} 9 re f")
            self.cmds.append(f"{color} rg {bar_x:.1f} {y - 2:.1f} {fill_w:.1f} 9 re f")
            self.cmds.append(
                f"BT /F2 8 Tf 0.15 0.20 0.26 rg {bar_x + max_w + 8:.1f} {y:.1f} Td ({score:.1f}/100) Tj ET"
            )
            self.y -= 15
        self.y -= 6

    def build(self):
        if self.cmds:
            self.pages.append("\n".join(self.cmds))
        # Build PDF objects: 1=Catalog, 2=Pages, 3=FontF1, 4=FontF2, then per-page Page + Content
        objects = []
        objects.append("1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj")
        page_refs = []
        next_id = 5
        page_objs = []
        for idx, stream in enumerate(self.pages):
            page_id = next_id
            content_id = next_id + 1
            next_id += 2
            page_refs.append(f"{page_id} 0 R")
            stream_bytes = stream.encode("latin-1", "replace")
            page_objs.append(
                f"{page_id} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
                f"/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {content_id} 0 R >> endobj"
            )
            page_objs.append(
                f"{content_id} 0 obj << /Length {len(stream_bytes)} >>\nstream\n{stream}\nendstream endobj"
            )
        objects.append(f"2 0 obj << /Type /Pages /Kids [{' '.join(page_refs)}] /Count {len(page_refs)} >> endobj")
        objects.append("3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj")
        objects.append("4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj")
        objects.extend(page_objs)

        out = ["%PDF-1.4\n"]
        offsets = [0]
        pos = len(out[0].encode("latin-1"))
        for obj in objects:
            offsets.append(pos)
            chunk = obj + "\n"
            out.append(chunk)
            pos += len(chunk.encode("latin-1"))
        xref_pos = pos
        out.append(f"xref\n0 {len(objects) + 1}\n")
        out.append("0000000000 65535 f \n")
        for off in offsets[1:]:
            out.append(f"{off:010d} 00000 n \n")
        out.append(
            f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n"
        )
        return "".join(out).encode("latin-1")


def generate_pdf(road, analysis, scenario, result=None, evaluation=None, validation=None):
    pdf = _PDFCanvas()
    dna = analysis.get("road_dna", {})

    pdf.heading("1. Executive Summary", size=14)
    pdf.paragraph(
        f"Corridor: {road['name']} ({road['region']})\n"
        f"Mission: Fix the road before it costs a life. This report summarises centreline geometry screening, "
        f"matched-seed counterfactual simulation, budget optimisation, and uncertainty bounds."
    )
    pdf.kpi_strip(
        [
            ("Corridor Length", f"{road['length']:.1f} m"),
            ("Road DNA Risk", f"{dna.get('overall_risk_index', 0):.1f} / 100"),
            ("Sight vs Stop", f"{analysis['sight_m']}m / {analysis['stopping_m']}m"),
            ("Completeness", f"{road['quality']['completeness']:.0%}"),
        ]
    )

    pdf.heading("2. Road Geometry & Data Provenance")
    missing_str = ", ".join(road["quality"]["missing"]) or "None of elevation, width, speed limit"
    pdf.paragraph(
        f"- Source: {road['source']} (Provenance: {dna.get('provenance_type', 'modelled')})\n"
        f"- Width: {road['width'] if road['width'] is not None else 'Missing (6.2 m assumed)'}\n"
        f"- Speed Limit Tag: {road['speed_limit'] if road['speed_limit'] is not None else 'Missing'}\n"
        f"- Missing Attributes: {missing_str}\n"
        f"- Scenario Configuration: {scenario['weather']} weather, {scenario['traffic']} traffic, seed {scenario['seed']}"
    )

    if dna.get("axes"):
        pdf.bar_chart(
            "Road DNA Structural Risk Fingerprint (0-100 Screening Scale):",
            [(a["label"], a["score"]) for a in dna["axes"]],
        )

    pdf.heading("3. Identified Safety Concerns & Supporting Evidence")
    if analysis["diagnostics"]:
        for d in analysis["diagnostics"]:
            meas = ", ".join(f"{k}={v}" for k, v in d["measurements"].items())
            pdf.paragraph(
                f"- {d['code']} {d['title']} [{d['severity'].upper()}] at {d['segment']} m ({meas}). "
                f"Investigation: {d.get('recommended_investigation', d['limitations'])}"
            )
    else:
        pdf.paragraph("- No screening thresholds triggered under the active configuration.")

    pdf.heading("4. Intervention Plan, Budget & Annual Maintenance")
    plan = result.get("plan", []) if result else []
    if plan:
        for item in plan:
            pdf.paragraph(
                f"- {item['name']} near chainage {item['at']:.1f} m: "
                f"INR {item['cost']:,} install | INR {item['maintenance']:,}/yr upkeep. ({item['constraint']})"
            )
        if result.get("heldout_loss") is not None:
            pdf.paragraph(
                f"Held-out robust objective: {result['baseline_loss']:.2f} -> {result['heldout_loss']:.2f} "
                f"(seeds {result['held_out_seeds']}; lower is preferred).",
                bold=True,
            )
    else:
        pdf.paragraph("- No optimisation plan attached to this report.")

    pdf.heading("5. Baseline & Experimental Evaluation")
    if evaluation and evaluation.get("summary"):
        for name, metrics in evaluation["summary"].items():
            c = metrics.get("collisions", {})
            cf = metrics.get("conflicts", {})
            if c.get("mean") is not None:
                ci = f"[{c['low']:.3f}, {c['high']:.3f}]" if c.get("low") is not None else "[n=1]"
                pdf.paragraph(
                    f"- {name}: Contacts/run = {c['mean']:.3f} {ci}, Serious conflicts/run = {cf.get('mean', 0):.3f}"
                )
        if evaluation.get("encounter_transitions", {}).get("RoadPatch plan"):
            tr = evaluation["encounter_transitions"]["RoadPatch plan"]
            pdf.paragraph(
                f"Contact-Conflict Shift: {tr.get('contacts_avoided_to_safe', 0)} cleared to safe, "
                f"{tr.get('contacts_shifted_to_conflict', 0)} shifted from contact to serious conflict."
            )
    else:
        pdf.paragraph("- No paired batch experiment attached. Run Research Lab for 100-seed confidence intervals.")

    pdf.heading("6. Research Methodology, Uncertainty & Limitations")
    pdf.paragraph(
        "Dynamics use fixed 0.2 s SI-unit steps, grade-adjusted friction braking, sampled driver reaction delays, "
        "and middle-ordinate sight approximations. Mixed-integer programming estimates pair residuals from matched seeds "
        "and re-evaluates shortlisted packages under the full simulator.\n"
        "LIMITATIONS: Vehicle envelopes, driver responses, and INR costs are illustrative research assumptions. "
        "Simulated outcomes are not field crash predictions. Field deployment requires physical survey, skid testing, "
        "qualified road-authority engineering review, and shadow sensing validation."
    )
    if validation and validation.get("validation_gap"):
        pdf.paragraph(f"Validation Workbench Note: {validation['validation_gap']}")

    pdf.heading("7. Proposed Validation & Deployment Pathway")
    pdf.paragraph(
        "1. Site Screening: Survey centreline, cross-section, sight triangles, friction, and spot speeds.\n"
        "2. Engineering Design: Replace illustrative INR costs with local schedule of rates and verify sign siting.\n"
        "3. Shadow Sensing: Log GhostRoad false alarms, latency, and stale states without issuing live advisories.\n"
        "4. Controlled Pilot: Monitor speed compliance and conflict surrogates under authority oversight."
    )
    return pdf.build()
