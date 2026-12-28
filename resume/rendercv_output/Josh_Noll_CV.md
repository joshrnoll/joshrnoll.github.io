# Josh Noll's CV

- Website: [joshrnoll.com](https://joshrnoll.com/)
- LinkedIn: [joshrnoll](https://linkedin.com/in/joshrnoll)
- GitHub: [joshrnoll](https://github.com/joshrnoll)


# Summary
Infrastructure Engineer building self-service Kubernetes platforms across AWS, Azure, and GCP. Leads production fleet upgrades and automates provisioning, rollouts, and recovery for engineering teams. Builds AI agent workflows into engineering and ops.

# Skills
Kubernetes, Amazon EKS, AWS, Azure, GCP, Pulumi, Ansible, Python, Linux, Helm, FluxCD, ArgoCD, Docker, Temporal, GitHub Actions, GitOps, PowerShell, Bash, FastAPI, MCP, OIDC, Traefik, Nginx, Tailscale, WireGuard, VMware, Proxmox, Windows Server, Active Directory

# Certifications
[CISSP](https://www.credly.com/badges/4df1206d-dc14-4302-83f4-cc5f8e76e2dc/public_url) | [SecurityX](https://www.credly.com/badges/ba45cd0c-fe71-4c6f-bfbf-9b8acdeeff9a/public_url) | [AZ-104](https://learn.microsoft.com/en-us/users/joshrnoll/credentials/A419160A7DC41331?ref=https%3A%2F%2Fjoshrnoll.com%2F) | [CCNA](https://www.credly.com/badges/218f2074-76ba-4d60-b0d5-5bc83c515052/public_url) | [Security+](https://www.credly.com/badges/76550d7d-a270-421c-8436-b0123897fdf8/public_url) | [Network+](https://www.credly.com/badges/cf3b9100-9b51-488b-84d5-4beb661bee83/public_url) | [AZ-900](https://learn.microsoft.com/api/credentials/share/en-us/joshrnoll/B91E76B27D0D2605?sharingId=236C17A9E269164) | [Project+](https://www.credly.com/badges/55af1db3-7fc7-46d2-bb42-7426ca70915e/public_url)

# Experience
## **Infrastructure Engineer**, Unstructured (*Feb 2026 – present*)

- Unblocked and led EKS upgrades across 21 AWS clusters with roughly $92K in annual AWS EKS Extended Support exposure ($4,380 per cluster per year). Made Kubernetes versions configurable, added cross-cloud validation, and pinned managed node groups to their respective control plane versions.

- Replaced 3 hours of manual kubectl work per configuration revision with self-service authoring. Built upgrade safeguards and a single workflow to preview and apply multiple changes in one rollout.

- Enabled operators to test each configuration revision on a canary instance before a fleet-wide rollout. Modeled immutable versions as Kubernetes CRDs, enforced them with admission controls, and integrated operator reconciliation with Pulumi and Temporal workflows.

- Eliminated the need to borrow environments or wait about 45 minutes for provisioning. Built self-service warm pools of ephemeral development environments across AWS, Azure, and GCP with reservation protection, automatic claim expiry, instance recycling, and automated acceptance tests.

- Cut Pulumi stack validation time by at least 50% with an AI agent skill that reserves an ephemeral development environment through the Model Context Protocol (MCP) and tests infrastructure changes against a local Temporal server.

- Automated GCP deployment and teardown to match AWS and Azure, verifying all 11 layers and 3 Helm charts end to end without manual intervention. Enabled keyless worker authentication with Workload Identity Federation and implemented time-limited privilege elevation.

- Enabled a production service cutover across all 5 deployment profiles by replacing manual service certificate distribution across AWS and Azure with hourly refreshes. Verified renewal end to end in staging and production canaries, eliminating the risk of recurring outages from expired credentials.

- Rolled out mandatory mypy type checking across 40+ Python packages with zero CI downtime. Audited 69 directories and found about 2,180 type errors across 37 directories. Scoped pre-merge CI checks to the packages affected by each change.

- Led production upgrades and platform releases through late-stage failures. Halted an unsafe rollout, resolved a plugin mismatch between staging and production, and verified the release end to end.

- Built a risk-based maintenance and migration plan for 23 dedicated instances. Compared live infrastructure with deployment previews to distinguish routine state refreshes from changes requiring intervention. Share on-call duties for infrastructure and the data plane.

- Reduced operator console API payloads by 97.6% and 91%, keeping all 7 tested navigations at or below 323 ms.

- Eliminated waits of up to 24 hours for accurate drift reports by making the Kubernetes operator recheck infrastructure immediately after deployment and clear stale findings automatically.

- Built an AI orchestrator for automated issue workers, CI and pull request monitoring, follow-up reviews, and production validation. Verified the system with 321 passing tests.

- Migrated 189 internal documentation pages to Git and automated updates across 199 repository sessions. Deployed Docusaurus and FastAPI with Okta OIDC, live pull request previews, and an authenticated MCP server.

- Migrated ingress from Nginx to Traefik and removed obsolete ingress controllers.



## **Data and Information Systems Engineer**, US Army (*Jan 2021 – Jan 2026*)

- Cut search time from over 20 minutes to under 10 seconds for 3rd Special Forces Group, shortening decision time by up to 15%. Built a 2 TB index from 22 TB of raw data using Azure App Service, Azure AI Search, Data Factory, and Data Lake Storage Gen2.

- Doubled the service desk’s ticket closure rate by building the Bastogne Automation Tool, a PowerShell module that automated account provisioning and compliance checks.

- Reduced active cybersecurity violations by 78%, from 32 to 7 in one month. Secured leadership support over 3 monthly board meetings and implemented a new cybersecurity policy.

- Kept Active Directory available to 150+ users across 8 geographically dispersed sites in austere environments.

- Presented a tactical network design to 5+ senior leaders and secured approval for a training exercise serving 50+ users.

- Led Windows Server 2019 upgrades on 34+ systems and managed the lifecycle of 750+ laptops.



## **Executive Assistant**, US Army Alaska (*Feb 2020 – Jan 2021*)

- Supported the Deputy Commanding General in executing the Army Arctic Strategy and provided Tier 1 support during the rapid transition to remote work and Microsoft Teams.



## **Platoon Leader**, US Army (*Mar 2019 – Nov 2020*)

- Led a 22-person cavalry platoon ranked first in the squadron during a combat training center rotation.

- Deployed secure tactical communications and managed $1M+ in equipment without loss or damage.



# Volunteering
## **Programming Director**, Arrowhead Research (*Jan 2026 – present*)

- Lead 4 engineering teams building portable systems for temporary sites through Black Relay Safehouse Systems. Coordinate fabrication, detection, survivability, and TAK integration.

- Built an Express backend that classified incoming MQTT sensor data and stored it in MongoDB. Automated container builds and deployments with GitHub Actions, GHCR, and Docker Compose.

- Presented an open-source contribution to goose at Moonshot Rodeo. Briefed a 5-person panel including the US Army CTO on how open-source work can reveal technical talent in the ranks.

- Built the Arrowhead Research and Black Relay websites, ran engineering sprints, and coordinated participation in MITRE eCTF competitions.



## **Web Developer**, Cybersecurity Canon (*Nov 2025 – May 2026*)

- Added search, filtering, and sorting to the WordPress site.

- Prototyped a replacement with Next.js, Supabase, and Resend for editorial review, publishing, and newsletter subscriptions. Briefed leadership on architectural trade-offs.



# Projects
**[Homelab as Code](https://github.com/joshrnoll/homelab-as-code):** Manage Talos Kubernetes clusters with FluxCD, expose services privately over Tailscale, and encrypt secrets with SOPS and age.

**[Homelab Ansible Collection](https://github.com/joshrnoll/ansible-collection-homelab):** Published roles on Ansible Galaxy to harden Linux hosts, install Docker, and configure Tailscale networking, Traefik, and Cloudflare DNS.

**[Convoy Connect](https://github.com/joshrnoll/convoy-connect):** Cut vehicle dispatch from over 3 hours to minutes by digitizing maintenance checks and automating dispatcher workflows.

# Education
**Webster University:** MA, Information Technology Management *(May 2022)*

**University of Wisconsin - Eau Claire:** BA, German *(May 2017)*

**Galvanize:** Software Development Immersive *(September 2025)*

**US Army Cyber Center of Excellence (CCOE):** Graduate, Information Systems Engineering Course *(October 2021)*
