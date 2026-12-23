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

Infrastructure Engineer specializing in Kubernetes platforms, infrastructure as code, and secure cloud operations across AWS, Azure, and GCP. Builds versioned, canary-safe fleet configuration, unblocks cluster upgrades at scale, and leads production releases and reliability fixes. CISSP, SecurityX, AZ-104, and CCNA certified; MA in IT Management.

== Skills

Kubernetes, AWS, Azure, GCP, Pulumi, Ansible, FluxCD, ArgoCD, Docker, Helm, Temporal, Python, PowerShell, Bash, Traefik, Nginx, Tailscale, WireGuard, Linux, VMware, Proxmox

== Certifications

#link("https://www.credly.com/badges/4df1206d-dc14-4302-83f4-cc5f8e76e2dc/public_url")[CISSP] | #link("https://www.credly.com/badges/ba45cd0c-fe71-4c6f-bfbf-9b8acdeeff9a/public_url")[SecurityX] | #link("https://learn.microsoft.com/en-us/users/joshrnoll/credentials/A419160A7DC41331?ref=https%3A%2F%2Fjoshrnoll.com%2F")[AZ-104] | #link("https://www.credly.com/badges/218f2074-76ba-4d60-b0d5-5bc83c515052/public_url")[CCNA]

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

    - Made drift detection self-healing after deployments and fixed operator-console bottlenecks, reducing API payloads by 97.6\% and 91\%.

    - Built an AI engineering orchestrator with automated issue workers, CI\/PR monitoring, re-review, and production validation.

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

    - Identified a chronic gap in user account management and built a custom PowerShell module from scratch, increasing service desk ticket closure speed by 100\%.

    - Authored an enterprise cybersecurity policy aligning technical controls with business priorities; secured C-suite buy-in and reduced violations by 75\%+.

    - Designed and presented a tactical network\/systems architecture to 5+ C-suite stakeholders, enabling buy-in for a training event supporting 50+ end users.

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
    - Coordinated senior leaders and technical teams supporting the U.S. Army Arctic Strategy.

  ],
)

  #regular-entry(
  [
    #strong[Platoon Leader], US Army (#emph[Mar 2019 – Nov 2020])

  ],
  [
  ],
  main-column-second-row: [
    - Led a 22-person Cavalry platoon; ranked \#1 in the squadron and accountable for \$1M+ in equipment.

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
    - Prototyped a modern platform to replace long-deferred WordPress infrastructure; communicated architectural trade-offs to leadership to enable enhanced extensibility.

  ],
)

== Projects

  #regular-entry(
  [
    #strong[#link("https://arrowheadresearch.org/black-relay")[Black Relay 2026: Safehouse Systems]]

  ],
  [
  ],
  main-column-second-row: [
    #summary[Designed and deployed the public program site for a four-month field-engineering initiative building a portable, survivable safehouse operating stack for temporary sites.]

  ],
)

  #regular-entry(
  [
    #strong[#link("https://github.com/joshrnoll/homelab-as-code")[Homelab as Code]]

  ],
  [
  ],
  main-column-second-row: [
    #summary[GitOps\/IaC platform deploying homelab services to Kubernetes on Talos Linux; uses FluxCD, Tailscale, SOPS, and age for secure multi-user operations and secret management.]

  ],
)

  #regular-entry(
  [
    #strong[#link("https://github.com/joshrnoll/ansible-collection-homelab")[Homelab Ansible Collection]]

  ],
  [
  ],
  main-column-second-row: [
    #summary[Published Ansible Galaxy roles that automate Linux server hardening, Docker installation, containerized service deployment, Tailscale networking, Traefik reverse proxying, and Cloudflare DNS records.]

  ],
)

  #regular-entry(
  [
    #strong[#link("https://github.com/joshrnoll/ansible-playbook-traefik-tailscale")[Traefik Install Playbook]]

  ],
  [
  ],
  main-column-second-row: [
    #summary[Ansible playbook that automates Traefik deployment with Tailscale and Traefik Kop across multiple hosts.]

  ],
)

== Education

#strong[Webster University:] MA, Information Technology Management #emph[(May 2022)]

#strong[University of Wisconsin - Eau Claire:] BA, German #emph[(May 2017)]

#strong[Galvanize:] Software Development Immersive #emph[(September 2025)]

#strong[US Army Cyber Center of Excellence (CCOE):] Graduate, Information Systems Engineering Course #emph[(October 2021)]
