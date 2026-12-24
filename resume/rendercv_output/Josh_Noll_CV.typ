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

Infrastructure Engineer: Kubernetes, IaC, secure AWS\/Azure\/GCP. Builds AI agent workflows into engineering and ops. Leads canaries, fleet upgrades, releases and reliability. CISSP, SecurityX, AZ-104, CCNA; MA, IT Management.

== Skills

Kubernetes, AWS, Azure, GCP, Pulumi, Ansible, FluxCD, ArgoCD, Docker, Helm, Temporal, Python, PowerShell, Bash, Traefik, Nginx, Tailscale, WireGuard, Linux, VMware, Proxmox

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
    - Designed versioned, immutable instance configuration with Kubernetes CRDs, Pulumi, Temporal, admission controls, and operator reconciliation, enabling canary changes before fleet-wide rollout.

    - Extended dedicated-instance deployments beyond AWS and Azure to GCP by setting up Workload Identity Federation for the Temporal worker and refining the Pulumi stack until Temporal workflows provisioned working instances and passed acceptance tests.

    - Unblocked Kubernetes upgrades across 21 AWS EKS clusters through configurable versions, cross-cloud validation, and managed node group version pinning.

    - Led a platform release through late-stage failures, halting unsafe promotion, fixing staging\/production plugin divergence, and validating production promotion end to end.

    - Assessed a 23-instance infrastructure fleet, distinguished refresh drift from material backlog, and produced a risk-based maintenance and migration plan.

    - Made post-deploy drift detection self-healing and cut operator-console API payloads by 97.6\% and 91\%.

    - Built an AI orchestrator for automated issue workers, CI\/PR monitoring, re-review, and prod validation.

  ],
)

  #regular-entry(
  [
    #strong[Data and Information Systems Engineer], US Army (#emph[Jan 2021 – Jan 2026])

  ],
  [
  ],
  main-column-second-row: [
    - Architected enterprise search with Azure Web App Service, Azure AI Search, Azure Data Factory, and Gen2 Data Lake; indexed 22TB of raw data into 2TB, cutting retrieval from 20+ minutes to under 10 seconds.

    - Deployed resilient Active Directory domain architecture across 8 geographically dispersed sites, maintaining service continuity for 150+ users in austere tactical environments.

  ],
)

  #regular-entry(
  [
    #strong[Executive Assistant], US Army (#emph[Feb 2020 – Jan 2021])

  ],
  [
  ],
  main-column-second-row: [
  ],
)

  #regular-entry(
  [
    #strong[Platoon Leader], US Army (#emph[Mar 2019 – Nov 2020])

  ],
  [
  ],
  main-column-second-row: [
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
    - Lead Black Relay 2026: Safehouse Systems, a four-month engineering initiative to build a portable, survivable operating stack for temporary sites across fabrication, detection, survivability, and TAK teams.

  ],
)

  #regular-entry(
  [
    #strong[Web Developer], Cybersecurity Canon (#emph[Nov 2025 – May 2026])

  ],
  [
  ],
  main-column-second-row: [
    - Prototyped a more extensible WordPress replacement and briefed leadership on architecture trade-offs.

  ],
)

== Projects

#strong[#link("https://github.com/joshrnoll/homelab-as-code")[Homelab as Code]:] Talos Kubernetes GitOps with FluxCD, Tailscale, SOPS, and age.

#strong[#link("https://github.com/joshrnoll/ansible-collection-homelab")[Homelab Ansible Collection]:] Galaxy roles for Linux hardening, Docker, and service networking.

== Education

#strong[Webster University:] MA, Information Technology Management #emph[(May 2022)]

#strong[University of Wisconsin - Eau Claire:] BA, German #emph[(May 2017)]

#strong[Galvanize:] Software Development Immersive #emph[(September 2025)]

#strong[US Army Cyber Center of Excellence (CCOE):] Graduate, Information Systems Engineering Course #emph[(October 2021)]
