export const COMPLEX_CORPORATE_FLOW = `---
config:
  theme: dark
---
flowchart TD
    %% Styling
    classDef shareholder fill:#e3f2fd,stroke:#1565c0,stroke-width:2px,color:#0d47a1
    classDef director fill:#fff3e0,stroke:#e65100,stroke-width:2px,color:#bf360c
    classDef board fill:#f3e5f5,stroke:#6a1b9a,stroke-width:2px,color:#4a148c
    classDef pct fill:#ffffff,stroke:#333,stroke-width:1px,color:#333,font-size:12px

    Shareholders[Shareholders<br/>Own the Company]:::shareholder
    BoardOfDirectors[Board of Directors<br/>Govern the Company]:::board

    %% Shareholder types
    SH1[Majority Shareholders<br/>>50% voting power]:::shareholder
    SH2[Minority Shareholders<br/><50% voting power]:::shareholder
    SH3[Institutional Investors<br/>30-40% of shares]:::shareholder
    SH4[Retail / Individual<br/>10-20% of shares]:::shareholder
    SH5[Founders & Insiders<br/>5-15% typical]:::shareholder

    %% Director types
    D1[Executive Directors<br/>CEO, CFO, COO]:::director
    D2[Non-Executive Directors<br/>Independent oversight]:::director
    D3[Independent Directors<br/>No material ties]:::director
    D4[Nominee Directors<br/>Appointed by major SH]:::director

    %% Relationships
    Shareholders -->|Elect / Appoint| BoardOfDirectors
    SH1 -->|50%+ votes| D4
    SH2 -->|<50% votes| D1
    SH3 -->|30-40% influence| D2
    SH4 -->|10-20% | D3

    %% Board composition
    BoardOfDirectors -->|Board Seat Split | D1
    BoardOfDirectors -->|Board Seat Split | D2
    BoardOfDirectors -->|Board Seat Split | D3
    BoardOfDirectors -->|Board Seat Split | D4

    %% Percentage subgraphs
    subgraph PctShareholders [📊 Typical Shareholding %]
        direction LR
        P1[>50% Majority<br/>controls]:::pct
        P2[20-49% Significant]:::pct
        P3[10-19% Minority]:::pct
        P4[<10% Small]:::pct
    end

    subgraph PctBoard [📊 Typical Board Composition %]
        direction LR
        B1[40-50%<br/>Exec + Independents]:::pct
        B2[20-30%<br/>Non-Executive]:::pct
        B3[10-20%<br/>Nominees]:::pct
        B4[5-10%<br/> Other]:::pct
    end

    %% Link percentages visually
    SH1 -.-> P1
    SH2 -.-> P2
    SH3 -.-> P3
    SH4 -.-> P4
    D1 -.-> B1
    D2 -.-> B2
    D3 -.-> B3
    D4 -.-> B4

    %% Legend note
    Note["🔑 Key: Directors govern; shareholders own."]:::pct
    BoardOfDirectors -.-> Note
    Shareholders -.-> Note
`
