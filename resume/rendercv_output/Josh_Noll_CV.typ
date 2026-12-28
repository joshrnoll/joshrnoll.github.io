// Import the rendercv function and all the refactored components
#import "@preview/rendercv:0.1.0": *

// Apply the rendercv template with custom configuration
#show: rendercv.with(
  name: "Josh Noll",
  footer: context { [#emph[Josh Noll -- #str(here().page())\/#str(counter(page).final().first())]] },
  top-note: [ #emph[Last updated in Feb 2026] ],
  locale-catalog-language: "en",
  page-size: "us-letter",
  page-top-margin: 0.5in,
  page-bottom-margin: 0.5in,
  page-left-margin: 0.5in,
  page-right-margin: 0.5in,
  page-show-footer: false,
  page-show-top-note: false,
  colors-body: rgb(0, 0, 0),
  colors-name: rgb(0, 0, 0),
  colors-headline: rgb(0, 0, 0),
  colors-connections: rgb(0, 0, 0),
  colors-section-titles: rgb(0, 0, 0),
  colors-links: rgb(0, 0, 0),
  colors-footer: rgb(128, 128, 128),
  colors-top-note: rgb(128, 128, 128),
  typography-line-spacing: 0.45em,
  typography-alignment: "justified",
  typography-date-and-location-column-alignment: right,
  typography-font-family-body: "Courier New",
  typography-font-family-name: "Courier New",
  typography-font-family-headline: "Courier New",
  typography-font-family-connections: "Courier New",
  typography-font-family-section-titles: "Courier New",
  typography-font-size-body: 11.5pt,
  typography-font-size-name: 25pt,
  typography-font-size-headline: 11pt,
  typography-font-size-connections: 11pt,
  typography-font-size-section-titles: 1.2em,
  typography-small-caps-name: false,
  typography-small-caps-headline: false,
  typography-small-caps-connections: false,
  typography-small-caps-section-titles: false,
  typography-bold-name: false,
  typography-bold-headline: false,
  typography-bold-connections: false,
  typography-bold-section-titles: true,
  links-underline: true,
  links-show-external-link-icon: true,
  header-alignment: center,
  header-photo-width: 3.5cm,
  header-space-below-name: 0.35cm,
  header-space-below-headline: 0.08cm,
  header-space-below-connections: 0.1cm,
  header-connections-hyperlink: true,
  header-connections-show-icons: true,
  header-connections-display-urls-instead-of-usernames: true,
  header-connections-separator: "|",
  header-connections-space-between-connections: 0.5cm,
  section-titles-type: "with_full_line",
  section-titles-line-thickness: 0.5pt,
  section-titles-space-above: 0.5cm,
  section-titles-space-below: 0.08cm,
  sections-allow-page-break: true,
  sections-space-between-text-based-entries: 0.1em,
  sections-space-between-regular-entries: 0.25em,
  entries-date-and-location-width: 4.15cm,
  entries-side-space: 0cm,
  entries-space-between-columns: 0.1cm,
  entries-allow-page-break: true,
  entries-short-second-row: false,
  entries-summary-space-left: 0cm,
  entries-summary-space-above: 0.08cm,
  entries-highlights-bullet:  "◦" ,
  entries-highlights-nested-bullet:  "-" ,
  entries-highlights-space-left: 0cm,
  entries-highlights-space-above: 0.04cm,
  entries-highlights-space-between-items: 0.04cm,
  entries-highlights-space-between-bullet-and-text: 0.3em,
  date: datetime(
    year: 2026,
    month: 2,
    day: 13,
  ),
)


= Josh Noll

#connections(
  [#link("https://joshrnoll.com/", icon: false, if-underline: false, if-color: false)[#connection-with-icon("link")[joshrnoll.com]]],
  [#link("https://linkedin.com/in/joshrnoll", icon: false, if-underline: false, if-color: false)[#connection-with-icon("linkedin")[linkedin.com\/in\/joshrnoll]]],
  [#link("https://github.com/joshrnoll", icon: false, if-underline: false, if-color: false)[#connection-with-icon("github")[github.com\/joshrnoll]]],
)
#v(0.5cm)
#connections(
)


== Summary

Infrastructure Engineer specializing in Kubernetes, infrastructure as code, and production reliability across AWS, Azure, and GCP. Led fleet upgrades that saved about \$52K annually and built tooling that cut validation time by at least 50\%. Builds AI agent workflows into engineering and ops.

== Skills

Kubernetes, Amazon EKS, AWS, Azure, GCP, Pulumi, Ansible, Python, Linux, Helm, FluxCD, ArgoCD, Docker, Temporal, GitHub Actions, GitOps, PowerShell, Bash, FastAPI, MCP, OIDC, Traefik, Nginx, Tailscale, WireGuard, VMware, Proxmox, Windows Server, Active Directory

== Certifications

#link("https://www.credly.com/badges/4df1206d-dc14-4302-83f4-cc5f8e76e2dc/public_url")[CISSP] | #link("https://www.credly.com/badges/ba45cd0c-fe71-4c6f-bfbf-9b8acdeeff9a/public_url")[SecurityX] | #link("https://learn.microsoft.com/en-us/users/joshrnoll/credentials/A419160A7DC41331?ref=https%3A%2F%2Fjoshrnoll.com%2F")[AZ-104] | #link("https://www.credly.com/badges/218f2074-76ba-4d60-b0d5-5bc83c515052/public_url")[CCNA] | #link("https://www.credly.com/badges/76550d7d-a270-421c-8436-b0123897fdf8/public_url")[Security+] | #link("https://www.credly.com/badges/cf3b9100-9b51-488b-84d5-4beb661bee83/public_url")[Network+] | #link("https://learn.microsoft.com/api/credentials/share/en-us/joshrnoll/B91E76B27D0D2605?sharingId=236C17A9E269164")[AZ-900] | #link("https://www.credly.com/badges/55af1db3-7fc7-46d2-bb42-7426ca70915e/public_url")[Project+]

== Experience

  #regular-entry(
  [
    #strong[Infrastructure Engineer], Unstructured (#emph[Feb 2026 – present])

  ],
  [
  ],
  main-column-second-row: [
    - Saved about \$52K annually by leading Kubernetes upgrades on roughly 12 production Dedicated Instances. Moving off AWS EKS Extended Support cut monthly costs by about \$365 per instance.

    - Unblocked Kubernetes upgrades across 21 AWS EKS clusters by making cluster versions configurable. Added cross-cloud validation for version changes and pinned each managed node group to the Kubernetes version running on its control plane.

    - Cut Pulumi stack validation time by at least 50\% by building a self-service reservation system for ephemeral development Dedicated Instances (Dev DIs). Shipped an AI agent skill that reserves a Dev DI over MCP and validates Pulumi changes against a local Temporal server.

    - Led production Dedicated Instance upgrades and platform releases through late-stage failures. Stopped an unsafe promotion, resolved a plugin mismatch between staging and production, then reran and verified the production rollout end to end.

    - Built a risk-based maintenance and migration plan for 23 instances. Compared live fleet status with deployment previews to distinguish routine state refreshes from changes that required intervention. Share the infrastructure and data plane on-call rotation.

    - Enabled teams to test configuration changes on a single canary instance before rolling them out across the fleet. Built immutable, versioned configurations using Kubernetes CRDs, admission controls, operator reconciliation, Pulumi, and Temporal.

    - Extended Dedicated Instance provisioning from AWS and Azure to GCP. Configured Workload Identity Federation for the Temporal worker and adapted the Pulumi stack until the provisioning workflow passed end-to-end acceptance tests.

    - Reduced operator console API payloads by 97.6\% and 91\% after diagnosing performance bottlenecks at production scale. All 7 tested navigations completed in 323 ms or less.

    - Eliminated a wait of up to 24 hours for accurate drift reports after deployments. Updated the Kubernetes operator to recheck infrastructure immediately and clear stale findings automatically.

    - Built an AI orchestrator that assigns issues to automated workers, monitors CI and pull requests, requests fresh reviews after fixes, and validates changes in production. Added an append-only event log, live dashboard, and terminal interface. Production validation included 321 passing tests.

    - Rolled out mypy to 40+ Python packages with zero CI downtime. Moved type checking into pre-merge checks across the infrastructure codebase so engineers could catch errors during review.

    - Migrated 189 Internal Docs pages to Git and automated updates across 199 repository sessions. Deployed Docusaurus and FastAPI with Docker, Helm, Okta OIDC, and an authenticated MCP server.

    - Gave reviewers authenticated live previews for every documentation pull request, eliminating the need to run Docusaurus locally.

    - Migrated ingress from Nginx to Traefik and removed obsolete ingress controllers.

    - Reviewed at least 297 pull requests and authored 162 across 11 repositories, with 140 merged. Work spanned infrastructure, release engineering, internal documentation, and developer tooling.

  ],
)

  #regular-entry(
  [
    #strong[Data and Information Systems Engineer], US Army (#emph[Jan 2021 – Jan 2026])

  ],
  [
  ],
  main-column-second-row: [
    - Cut search time from over 20 minutes to under 10 seconds for 3rd Special Forces Group, shortening decision time by up to 15\%. Built a 2 TB index from 22 TB of raw data using Azure App Service, Azure AI Search, Data Factory, and Data Lake Storage Gen2.

    - Doubled the service desk’s ticket closure rate by building the Bastogne Automation Tool, a PowerShell module that automated account provisioning and compliance checks.

    - Reduced active cybersecurity violations by 78\%, from 32 to 7 in one month. Secured leadership support over 3 monthly board meetings and implemented a new cybersecurity policy.

    - Kept Active Directory available to 150+ users across 8 geographically dispersed sites in austere environments.

    - Presented a tactical network design to 5+ senior leaders and secured approval for a training exercise serving 50+ users.

    - Led Windows Server 2019 upgrades on 34+ systems and managed the lifecycle of 750+ laptops.

  ],
)

  #regular-entry(
  [
    #strong[Executive Assistant], US Army Alaska (#emph[Feb 2020 – Jan 2021])

  ],
  [
  ],
  main-column-second-row: [
    - Supported the Deputy Commanding General in executing the Army Arctic Strategy and provided Tier 1 support during the rapid transition to remote work and Microsoft Teams.

  ],
)

  #regular-entry(
  [
    #strong[Platoon Leader], US Army (#emph[Mar 2019 – Nov 2020])

  ],
  [
  ],
  main-column-second-row: [
    - Led a 22-person cavalry platoon ranked first in the squadron during a combat training center rotation.

    - Deployed secure tactical communications and managed \$1M+ in equipment without loss or damage.

  ],
)

== Volunteering

  #regular-entry(
  [
    #strong[Programming Director], Arrowhead Research (#emph[Jan 2026 – present])

  ],
  [
  ],
  main-column-second-row: [
    - Lead 4 engineering teams building portable systems for temporary sites through Black Relay Safehouse Systems. Coordinate fabrication, detection, survivability, and TAK integration.

    - Built an Express backend that classified incoming MQTT sensor data and stored it in MongoDB. Automated container builds and deployments with GitHub Actions, GHCR, and Docker Compose.

    - Presented an open-source contribution to goose at Moonshot Rodeo. Briefed a 5-person panel including the US Army CTO on how open-source work can reveal technical talent in the ranks.

    - Built the Arrowhead Research and Black Relay websites, ran engineering sprints, and coordinated participation in MITRE eCTF competitions.

  ],
)

  #regular-entry(
  [
    #strong[Web Developer], Cybersecurity Canon (#emph[Nov 2025 – May 2026])

  ],
  [
  ],
  main-column-second-row: [
    - Added search, filtering, and sorting to the WordPress site.

    - Prototyped a replacement with Next.js, Supabase, and Resend for editorial review, publishing, and newsletter subscriptions. Briefed leadership on architectural trade-offs.

  ],
)

== Projects

#strong[#link("https://github.com/joshrnoll/homelab-as-code")[Homelab as Code]:] Manage Talos Kubernetes clusters with FluxCD, expose services privately over Tailscale, and encrypt secrets with SOPS and age.

#strong[#link("https://github.com/joshrnoll/ansible-collection-homelab")[Homelab Ansible Collection]:] Published roles on Ansible Galaxy to harden Linux hosts, install Docker, and configure Tailscale networking, Traefik, and Cloudflare DNS.

#strong[#link("https://github.com/joshrnoll/convoy-connect")[Convoy Connect]:] Cut vehicle dispatch from over 3 hours to minutes by digitizing maintenance checks and automating dispatcher workflows.

== Education

#strong[Webster University:] MA, Information Technology Management #emph[(May 2022)]

#strong[University of Wisconsin - Eau Claire:] BA, German #emph[(May 2017)]

#strong[Galvanize:] Software Development Immersive #emph[(September 2025)]

#strong[US Army Cyber Center of Excellence (CCOE):] Graduate, Information Systems Engineering Course #emph[(October 2021)]
