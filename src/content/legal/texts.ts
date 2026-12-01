/**
 * Imprint, privacy policy and terms of use of installer.dev and instl.sh, in German and English.
 *
 * The German text is binding and the English text is its translation. Every
 * section exists in both languages under the same id, so change them
 * together. A change to what the site does with visitor data (a new service,
 * a form, an embed, a cookie) needs a matching change to the privacy policy
 * in the same commit. The operator's name, address and email come from the
 * imprint API, never from this file.
 */

export type LegalLocale = "de" | "en";

export type LegalBlock =
  | string
  | { list: readonly string[] }
  /** Lines of an address, set without paragraph spacing. */
  | { lines: readonly string[] }
  /** The operator's name, postal address and email from the imprint API. */
  | { operator: true };

export interface LegalSection {
  id: string;
  heading: string;
  blocks: readonly LegalBlock[];
}

export interface LegalDocument {
  title: string;
  intro?: string;
  sections: readonly LegalSection[];
  updated?: string;
  /** States which language version is binding. */
  precedence: string;
}

export interface ImprintLabels {
  basis: string;
  contact: string;
  email: string;
  businessId: string;
  responsible: string;
  responsibleNote: string;
}

const precedence = {
  de: "Maßgeblich ist diese deutsche Fassung. Die englische Fassung ist eine Übersetzung.",
  en: "This is a translation. If the English and the German version differ, the German version prevails.",
} as const;

const vercelAddress = "Vercel Inc., 440 N Barranca Avenue #4133, Covina, CA 91723, USA";
const googleAddress = "Google Cloud EMEA Limited, 70 Sir John Rogerson's Quay, Dublin 2, Ireland";

const authority = [
  "Der Landesbeauftragte für den Datenschutz und die Informationsfreiheit Baden-Württemberg",
  "Lautenschlagerstraße 20",
  "70173 Stuttgart",
  "www.baden-wuerttemberg.datenschutz.de",
] as const;

export const imprintLabels: Record<LegalLocale, ImprintLabels> = {
  de: {
    basis: "Angaben gemäß § 5 DDG",
    contact: "Kontakt",
    email: "E-Mail",
    businessId: "Wirtschafts-Identifikationsnummer",
    responsible: "Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV",
    responsibleNote: "Anschrift wie oben.",
  },
  en: {
    basis: "Information according to § 5 DDG",
    contact: "Contact",
    email: "Email",
    businessId: "Business ID (Wirtschafts-Identifikationsnummer)",
    responsible: "Responsible for content under § 18 (2) MStV",
    responsibleNote: "Address as above.",
  },
};

export const imprint: Record<LegalLocale, LegalDocument> = {
  de: {
    title: "Impressum",
    sections: [
      {
        id: "dispute-resolution",
        heading: "Verbraucherstreitbeilegung",
        blocks: ["Ich bin weder bereit noch verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen."],
      },
      {
        id: "liability-content",
        heading: "Haftung für Inhalte",
        blocks: [
          "Für eigene Inhalte auf dieser Website, einschließlich der von ihr erzeugten Installationsskripte, bin ich nach den allgemeinen Gesetzen verantwortlich. Ich erstelle die Inhalte mit Sorgfalt, übernehme jedoch keine Gewähr für ihre Richtigkeit, Vollständigkeit und Aktualität.",
          "Die Installationsskripte laden Software herunter, die Dritte auf GitHub veröffentlichen. Diese Software ist kein eigener Inhalt dieser Website. Für sie ist der jeweilige Herausgeber verantwortlich.",
          "Für fremde Informationen, die ich übermittle oder speichere, gelten die Haftungsbeschränkungen der Art. 4 bis 8 der Verordnung (EU) 2022/2065 (Digital Services Act) in Verbindung mit § 7 DDG. Insbesondere bin ich nicht verpflichtet, solche Informationen allgemein zu überwachen oder aktiv nach Tatsachen oder Umständen zu forschen, die auf eine rechtswidrige Tätigkeit hinweisen.",
          "Verpflichtungen zur Entfernung von Informationen oder zur Sperrung ihrer Nutzung nach den allgemeinen Gesetzen bleiben hiervon unberührt. Eine Haftung kommt insoweit erst ab dem Zeitpunkt in Betracht, zu dem ich von einer konkreten Rechtsverletzung Kenntnis erlange. Sobald mir eine solche Rechtsverletzung bekannt wird, entferne ich die betreffenden Inhalte unverzüglich.",
        ],
      },
      {
        id: "liability-links",
        heading: "Haftung für Links",
        blocks: [
          "Diese Website enthält Links zu externen Websites Dritter, insbesondere zu Repositories auf GitHub, auf deren Inhalte ich keinen Einfluss habe. Für die Inhalte der verlinkten Seiten ist ausschließlich der jeweilige Anbieter oder Betreiber verantwortlich.",
          "Eine dauerhafte inhaltliche Kontrolle der verlinkten Seiten ist ohne konkrete Anhaltspunkte für eine Rechtsverletzung nicht zumutbar. Sobald mir eine Rechtsverletzung bekannt wird, entferne ich den betreffenden Link unverzüglich.",
        ],
      },
      {
        id: "copyright",
        heading: "Urheberrecht",
        blocks: [
          "Die Software dieser Website, einschließlich der Vorlagen der Installationsskripte, ist Open Source. Für sie gilt ausschließlich die im Repository github.com/installer/installer angegebene MIT-Lizenz.",
          "Die übrigen von mir für diese Website erstellten Inhalte und Werke unterliegen dem deutschen Urheberrecht. Jede Vervielfältigung, Bearbeitung, Verbreitung und sonstige Verwertung außerhalb der Grenzen des Urheberrechts bedarf meiner vorherigen schriftlichen Zustimmung.",
          "Sollten Sie auf eine Urheberrechtsverletzung aufmerksam werden, bitte ich um einen Hinweis. Sobald mir eine Rechtsverletzung bekannt wird, entferne ich die betreffenden Inhalte unverzüglich.",
        ],
      },
      {
        id: "trademarks",
        heading: "Marken",
        blocks: [
          "Namen fremder Plattformen, Projekte und Produkte, etwa GitHub, Linux, macOS und Windows, sind Marken ihrer jeweiligen Inhaber. Sie dienen ausschließlich der Kennzeichnung und bedeuten weder eine Empfehlung noch eine geschäftliche Verbindung.",
        ],
      },
    ],
    precedence: precedence.de,
  },
  en: {
    title: "Imprint",
    sections: [
      {
        id: "dispute-resolution",
        heading: "Consumer dispute resolution",
        blocks: ["I am neither willing nor obliged to take part in dispute resolution proceedings before a consumer arbitration board."],
      },
      {
        id: "liability-content",
        heading: "Liability for content",
        blocks: [
          "I am responsible for my own content on this website, including the install scripts it generates, in accordance with the general laws. I prepare the content with care, but I do not warrant that it is accurate, complete or up to date.",
          "The install scripts download software that third parties publish on GitHub. This software is not content of this website. Its publisher is responsible for it.",
          "For third-party information that I transmit or store, the limitations of liability in Articles 4 to 8 of Regulation (EU) 2022/2065 (Digital Services Act) in conjunction with § 7 DDG apply. In particular, I am under no general obligation to monitor such information or to actively look for facts or circumstances that indicate illegal activity.",
          "Obligations under the general laws to remove information or to block its use remain unaffected. Liability in this respect arises only from the moment I obtain knowledge of a specific infringement. Once I become aware of one, I will remove the content concerned without undue delay.",
        ],
      },
      {
        id: "liability-links",
        heading: "Liability for links",
        blocks: [
          "This website links to external websites operated by third parties, in particular to repositories on GitHub. I have no influence over their content. The provider or operator of a linked page is solely responsible for its content.",
          "Continuous monitoring of linked pages is not reasonable without concrete indications of an infringement. Once I become aware of an infringement, I will remove the link concerned without undue delay.",
        ],
      },
      {
        id: "copyright",
        heading: "Copyright",
        blocks: [
          "The software of this website, including the templates of the install scripts, is open source. It is governed solely by the MIT licence stated in the repository github.com/installer/installer.",
          "Other content and works I created for this website are subject to German copyright law. Any reproduction, adaptation, distribution or other use beyond the limits of copyright law requires my prior written consent.",
          "If you become aware of a copyright infringement, please let me know. Once I become aware of an infringement, I will remove the content concerned without undue delay.",
        ],
      },
      {
        id: "trademarks",
        heading: "Trademarks",
        blocks: [
          "Names of third-party platforms, projects and products, such as GitHub, Linux, macOS and Windows, are trademarks of their respective owners. They are used only to identify them and do not imply any endorsement or affiliation.",
        ],
      },
    ],
    precedence: precedence.en,
  },
};

export const privacy: Record<LegalLocale, LegalDocument> = {
  de: {
    title: "Datenschutz",
    intro:
      "Diese Erklärung informiert Sie darüber, welche personenbezogenen Daten beim Besuch von installer.dev und instl.sh und beim Abruf der Installationsskripte verarbeitet werden, zu welchem Zweck und auf welcher Rechtsgrundlage dies geschieht und welche Rechte Sie haben.",
    sections: [
      {
        id: "controller",
        heading: "1. Verantwortlicher",
        blocks: [
          "Verantwortlicher für die Datenverarbeitung auf dieser Website im Sinne der Datenschutz-Grundverordnung (DSGVO) ist:",
          { operator: true },
          "Ein Datenschutzbeauftragter ist nicht bestellt, da hierzu keine gesetzliche Pflicht besteht.",
        ],
      },
      {
        id: "summary",
        heading: "2. Das Wichtigste in Kürze",
        blocks: [
          {
            list: [
              "Diese Website verwendet keine Tracking- oder Werbe-Cookies. Es gibt keine Benutzerkonten.",
              "Schriftarten liefert diese Website selbst aus. Inhalte von Drittanbietern werden nicht eingebunden.",
              "Abrufe von Installationsskripten werden gezählt. Gespeichert werden nur Repository, Plattform, Tag und Anzahl, keine IP-Adressen und keine Browserdaten.",
              "Die Installationsskripte senden keine Daten an diese Website. Sie fragen auf Ihrem Rechner direkt bei GitHub an.",
              "Die Reichweitenmessung erfolgt ohne Cookies und ohne Wiedererkennung von Besuchern über mehrere Tage oder über verschiedene Websites hinweg.",
              "Ihre Daten werden nicht verkauft und nicht für Werbung verwendet.",
            ],
          },
        ],
      },
      {
        id: "hosting",
        heading: "3. Hosting und Server-Logdateien",
        blocks: [
          `Diese Website wird bei ${vercelAddress}, gehostet. Vercel verarbeitet Daten in meinem Auftrag auf Grundlage eines Auftragsverarbeitungsvertrags nach Art. 28 DSGVO.`,
          "Bei jedem Abruf einer Seite oder eines Installationsskripts verarbeitet Vercel technisch notwendige Daten, die Ihr Browser oder Ihr Terminal übermittelt:",
          {
            list: [
              "IP-Adresse",
              "Datum und Uhrzeit des Abrufs",
              "aufgerufene Adresse (URL) und übertragene Datenmenge",
              "Statuscode der Antwort",
              "Seite, von der aus der Abruf erfolgte (Referrer)",
              "Browser oder Programm und Betriebssystem (User-Agent)",
            ],
          },
          "Diese Verarbeitung ist erforderlich, um die Website und die Skripte auszuliefern und ihre Stabilität und Sicherheit zu gewährleisten, etwa zur Abwehr von Angriffen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Mein berechtigtes Interesse liegt im sicheren und fehlerfreien Betrieb der Website.",
          "Logdaten werden nur so lange gespeichert, wie es für diese Zwecke erforderlich ist, und anschließend gelöscht. Ich führe diese Daten nicht mit anderen Datenquellen zusammen.",
          "Zur Abwehr von Angriffen kann Vercel im Einzelfall ein technisch notwendiges Cookie setzen, etwa nach einer Sicherheitsprüfung Ihres Browsers. Dieses Cookie dient ausschließlich dem Schutz der Website und wird nicht zur Auswertung Ihres Verhaltens verwendet. Es ist für die Bereitstellung der Website unbedingt erforderlich, sodass keine Einwilligung nötig ist (§ 25 Abs. 2 Nr. 2 TDDDG).",
        ],
      },
      {
        id: "install-counts",
        heading: "4. Zählung der Installationen",
        blocks: [
          "Wenn ein Installationsskript abgerufen wird, erhöhe ich einen Zähler für das Repository, die Plattform (Linux, macOS oder Windows) und den Kalendertag. Gespeichert werden ausschließlich diese Angaben und die Anzahl. Die Zähler enthalten keine personenbezogenen Daten und werden auf der Website und über eine Programmierschnittstelle veröffentlicht.",
          "Um Abrufe durch Browser und Suchmaschinen nicht mitzuzählen, wird der User-Agent des Abrufs im Moment der Anfrage ausgewertet und anschließend verworfen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Mein berechtigtes Interesse liegt darin, Entwicklern die Verbreitung ihrer Projekte zu zeigen.",
          "Die Zähler liegen in einer Datenbank auf einem Server der Hetzner Online GmbH, Industriestr. 25, 91710 Gunzenhausen, Deutschland, die ich selbst betreibe.",
        ],
      },
      {
        id: "scripts",
        heading: "5. Installationsskripte und GitHub",
        blocks: [
          "Wenn Sie ein Installationsskript ausführen, fragt es auf Ihrem Rechner die GitHub-Programmierschnittstelle (api.github.com) nach der passenden Veröffentlichung und lädt die Dateien von den Servern von GitHub. Diese Anfragen gehen direkt von Ihrem Rechner an GitHub, nicht an diese Website. Für sie gilt die Datenschutzerklärung von GitHub, Inc. Haben Sie die Umgebungsvariable GITHUB_TOKEN oder GH_TOKEN gesetzt, sendet das Skript den Token ausschließlich an api.github.com.",
          "Das Skript sendet keine Daten an diese Website und meldet weder Erfolg noch Fehler einer Installation zurück.",
        ],
      },
      {
        id: "analytics",
        heading: "6. Reichweitenmessung mit Vercel Web Analytics",
        blocks: [
          "Um zu verstehen, wie diese Website genutzt wird, setze ich Vercel Web Analytics ein, einen Dienst der Vercel Inc. (Anschrift siehe oben). Die Messung betrifft nur Seitenaufrufe im Browser, nicht den Abruf von Installationsskripten.",
          "Der Dienst arbeitet nach Angaben von Vercel ohne Cookies: Er speichert keine Informationen auf Ihrem Gerät und liest keine dort gespeicherten Informationen aus. Eine Einwilligung nach § 25 TDDDG ist daher nicht erforderlich.",
          "Erfasst werden:",
          {
            list: [
              "die aufgerufene Seite und der Zeitpunkt des Abrufs",
              "die verweisende Website (Referrer)",
              "Browser, Betriebssystem und Gerätetyp",
              "das Land, aus dem der Abruf erfolgt, abgeleitet aus der IP-Adresse. Die IP-Adresse selbst wird dabei nach Angaben von Vercel nicht gespeichert.",
            ],
          },
          "Um Seitenaufrufe einem Besuch zuordnen zu können, bildet Vercel aus Angaben der Anfrage einen Hashwert. Dieser Wert wird nach Angaben von Vercel täglich verworfen. Besucher werden daher weder über mehrere Tage noch über verschiedene Websites hinweg wiedererkannt. Ich erhalte ausschließlich zusammengefasste Statistiken und kann einzelne Personen nicht identifizieren.",
          "Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Mein berechtigtes Interesse liegt darin, die Reichweite der Website zu kennen und sie zu verbessern. Sie können dieser Verarbeitung jederzeit widersprechen (siehe Abschnitt 10).",
        ],
      },
      {
        id: "transfers",
        heading: "7. Datenübermittlung in die USA",
        blocks: [
          "Vercel Inc. hat ihren Sitz in den USA, und Google kann Daten auf Servern ihrer Muttergesellschaft Google LLC in den USA verarbeiten. Personenbezogene Daten können daher in die USA und in andere Länder außerhalb der Europäischen Union übermittelt werden, in denen diese Anbieter oder ihre Unterauftragsverarbeiter Rechenzentren betreiben.",
          "Die Übermittlung stützt sich auf den Angemessenheitsbeschluss der Europäischen Kommission zum EU-U.S. Data Privacy Framework (Art. 45 DSGVO), soweit der jeweilige Anbieter unter diesem Rahmen zertifiziert ist, und im Übrigen auf die Standardvertragsklauseln der Europäischen Kommission (Art. 46 Abs. 2 lit. c DSGVO), die Bestandteil der Auftragsverarbeitungsverträge mit Vercel und Google sind.",
        ],
      },
      {
        id: "email",
        heading: "8. Kontaktaufnahme per E-Mail",
        blocks: [
          "Wenn Sie mir eine E-Mail schreiben, verarbeite ich Ihre E-Mail-Adresse und den Inhalt Ihrer Nachricht, um Ihr Anliegen zu bearbeiten. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Mein berechtigtes Interesse liegt in der Beantwortung von Anfragen. Zielt Ihre Anfrage auf den Abschluss eines Vertrags, ist Rechtsgrundlage Art. 6 Abs. 1 lit. b DSGVO.",
          `Mein E-Mail-Postfach wird über Google Workspace bereitgestellt, einen Dienst der ${googleAddress}. Google verarbeitet die E-Mails in meinem Auftrag auf Grundlage eines Auftragsverarbeitungsvertrags nach Art. 28 DSGVO.`,
          "Ich lösche Ihre Nachricht, sobald Ihr Anliegen erledigt ist und keine gesetzlichen Aufbewahrungspflichten entgegenstehen.",
        ],
      },
      {
        id: "links",
        heading: "9. Links zu anderen Websites",
        blocks: [
          "Diese Website enthält Links zu anderen Websites, vor allem zu Repositories auf GitHub. Es handelt sich um einfache Links. Solange Sie einen Link nicht anklicken, werden keine Daten an den jeweiligen Anbieter übermittelt. Nach dem Anklicken gilt die Datenschutzerklärung des jeweiligen Anbieters.",
        ],
      },
      {
        id: "rights",
        heading: "10. Ihre Rechte",
        blocks: [
          "Nach der DSGVO stehen Ihnen folgende Rechte zu:",
          {
            list: [
              "Auskunft über die zu Ihrer Person gespeicherten Daten (Art. 15)",
              "Berichtigung unrichtiger Daten (Art. 16)",
              "Löschung (Art. 17)",
              "Einschränkung der Verarbeitung (Art. 18)",
              "Datenübertragbarkeit (Art. 20)",
              "Widerspruch gegen die Verarbeitung (Art. 21)",
            ],
          },
          "Widerspruchsrecht: Soweit ich Daten auf Grundlage berechtigter Interessen (Art. 6 Abs. 1 lit. f DSGVO) verarbeite, können Sie der Verarbeitung jederzeit aus Gründen widersprechen, die sich aus Ihrer besonderen Situation ergeben.",
          "Zur Ausübung Ihrer Rechte genügt eine E-Mail an die oben genannte Adresse.",
          "Sie haben außerdem das Recht, sich bei einer Datenschutz-Aufsichtsbehörde zu beschweren (Art. 77 DSGVO). Für mich zuständig ist:",
          { lines: authority },
          "Sie können sich auch an die Aufsichtsbehörde Ihres Wohnorts wenden.",
        ],
      },
      {
        id: "obligation",
        heading: "11. Pflicht zur Bereitstellung, automatisierte Entscheidungen",
        blocks: [
          "Sie sind weder gesetzlich noch vertraglich verpflichtet, personenbezogene Daten bereitzustellen. Die Übermittlung der technisch notwendigen Daten ist allerdings Voraussetzung dafür, dass Ihr Browser oder Ihr Terminal die Website und die Skripte abrufen kann. Eine automatisierte Entscheidungsfindung einschließlich Profiling findet nicht statt.",
        ],
      },
      {
        id: "changes",
        heading: "12. Änderungen dieser Erklärung",
        blocks: ["Ich passe diese Erklärung an, wenn sich die Website oder die Rechtslage ändert. Es gilt die jeweils hier veröffentlichte Fassung."],
      },
    ],
    updated: "Stand: Dezember 2026",
    precedence: precedence.de,
  },
  en: {
    title: "Privacy policy",
    intro:
      "This policy explains which personal data is processed when you visit installer.dev or instl.sh or download an install script, for what purpose and on what legal basis, and which rights you have.",
    sections: [
      {
        id: "controller",
        heading: "1. Controller",
        blocks: [
          "The controller responsible for data processing on this website within the meaning of the General Data Protection Regulation (GDPR) is:",
          { operator: true },
          "No data protection officer has been appointed, because there is no legal obligation to appoint one.",
        ],
      },
      {
        id: "summary",
        heading: "2. In brief",
        blocks: [
          {
            list: [
              "This website uses no tracking or advertising cookies. There are no user accounts.",
              "Fonts are delivered by this website itself. No third-party content is embedded.",
              "Downloads of install scripts are counted. Only the repository, the platform, the day and the count are stored, no IP addresses and no browser data.",
              "The install scripts send no data to this website. They ask GitHub directly from your computer.",
              "Visits are measured without cookies and without recognising visitors across several days or across websites.",
              "Your data is not sold and not used for advertising.",
            ],
          },
        ],
      },
      {
        id: "hosting",
        heading: "3. Hosting and server log files",
        blocks: [
          `This website is hosted by ${vercelAddress}. Vercel processes data on my behalf on the basis of a data processing agreement under Art. 28 GDPR.`,
          "Each time a page or an install script is requested, Vercel processes technically necessary data that your browser or terminal transmits:",
          {
            list: [
              "IP address",
              "date and time of the request",
              "the address (URL) requested and the amount of data transferred",
              "status code of the response",
              "the page from which the request came (referrer)",
              "browser or program and operating system (user agent)",
            ],
          },
          "This processing is necessary to deliver the website and the scripts and to keep them stable and secure, for example to fend off attacks. The legal basis is Art. 6 (1) (f) GDPR. My legitimate interest is the secure and error-free operation of the website.",
          "Log data is stored only for as long as these purposes require and is then deleted. I do not combine this data with other data sources.",
          "To fend off attacks, Vercel may in individual cases set a technically necessary cookie, for example after a security check of your browser. This cookie serves solely to protect the website and is not used to analyse your behaviour. It is strictly necessary for providing the website, so no consent is required (§ 25 (2) no. 2 TDDDG).",
        ],
      },
      {
        id: "install-counts",
        heading: "4. Counting installs",
        blocks: [
          "When an install script is requested, I increase a counter for the repository, the platform (Linux, macOS or Windows) and the calendar day. Only these details and the count are stored. The counters contain no personal data and are published on the website and through an API.",
          "To leave out requests from browsers and search engines, the user agent of the request is evaluated at the moment of the request and then discarded. The legal basis is Art. 6 (1) (f) GDPR. My legitimate interest is to show developers how widely their projects are used.",
          "The counters are kept in a database on a server of Hetzner Online GmbH, Industriestr. 25, 91710 Gunzenhausen, Germany, which I operate myself.",
        ],
      },
      {
        id: "scripts",
        heading: "5. Install scripts and GitHub",
        blocks: [
          "When you run an install script, it asks the GitHub API (api.github.com) for the matching release from your computer and downloads the files from GitHub's servers. These requests go directly from your computer to GitHub, not to this website. GitHub, Inc.'s privacy statement applies to them. If you have set the environment variable GITHUB_TOKEN or GH_TOKEN, the script sends the token only to api.github.com.",
          "The script sends no data to this website and reports neither the success nor the failure of an install.",
        ],
      },
      {
        id: "analytics",
        heading: "6. Audience measurement with Vercel Web Analytics",
        blocks: [
          "To understand how this website is used, I use Vercel Web Analytics, a service of Vercel Inc. (address above). It measures page views in the browser only, not downloads of install scripts.",
          "According to Vercel, the service works without cookies: it stores no information on your device and reads no information stored there. Consent under § 25 TDDDG is therefore not required.",
          "The following is recorded:",
          {
            list: [
              "the page requested and the time of the request",
              "the referring website (referrer)",
              "browser, operating system and device type",
              "the country the request comes from, derived from the IP address. According to Vercel, the IP address itself is not stored in the process.",
            ],
          },
          "To assign page views to one visit, Vercel forms a hash value from details of the request. According to Vercel, this value is discarded daily. Visitors are therefore not recognised across several days or across different websites. I receive aggregated statistics only and cannot identify individual persons.",
          "The legal basis is Art. 6 (1) (f) GDPR. My legitimate interest is to know the reach of the website and to improve it. You may object to this processing at any time (see section 10).",
        ],
      },
      {
        id: "transfers",
        heading: "7. Data transfers to the USA",
        blocks: [
          "Vercel Inc. is based in the USA, and Google may process data on servers of its parent company Google LLC in the USA. Personal data may therefore be transferred to the USA and to other countries outside the European Union in which these providers or their sub-processors operate data centres.",
          "The transfer is based on the European Commission's adequacy decision for the EU-U.S. Data Privacy Framework (Art. 45 GDPR), to the extent that the respective provider is certified under that framework, and otherwise on the European Commission's Standard Contractual Clauses (Art. 46 (2) (c) GDPR), which form part of the data processing agreements with Vercel and Google.",
        ],
      },
      {
        id: "email",
        heading: "8. Contact by email",
        blocks: [
          "If you write me an email, I process your email address and the content of your message in order to deal with your request. The legal basis is Art. 6 (1) (f) GDPR. My legitimate interest is to answer enquiries. If your enquiry is aimed at concluding a contract, the legal basis is Art. 6 (1) (b) GDPR.",
          `My mailbox is provided by Google Workspace, a service of ${googleAddress}. Google processes the emails on my behalf on the basis of a data processing agreement under Art. 28 GDPR.`,
          "I delete your message once the matter is settled and no statutory retention obligations prevent deletion.",
        ],
      },
      {
        id: "links",
        heading: "9. Links to other websites",
        blocks: [
          "This website contains links to other websites, mostly to repositories on GitHub. These are plain links. As long as you do not click a link, no data is transmitted to the respective provider. After you click, the privacy policy of the respective provider applies.",
        ],
      },
      {
        id: "rights",
        heading: "10. Your rights",
        blocks: [
          "Under the GDPR you have the following rights:",
          {
            list: [
              "access to the data stored about you (Art. 15)",
              "rectification of inaccurate data (Art. 16)",
              "erasure (Art. 17)",
              "restriction of processing (Art. 18)",
              "data portability (Art. 20)",
              "objection to processing (Art. 21)",
            ],
          },
          "Right to object: where I process data on the basis of legitimate interests (Art. 6 (1) (f) GDPR), you may object to the processing at any time on grounds relating to your particular situation.",
          "To exercise your rights, an email to the address given above is sufficient.",
          "You also have the right to lodge a complaint with a data protection supervisory authority (Art. 77 GDPR). The authority responsible for me is:",
          { lines: authority },
          "You may also contact the supervisory authority at your place of residence.",
        ],
      },
      {
        id: "obligation",
        heading: "11. Obligation to provide data, automated decisions",
        blocks: [
          "You are under no legal or contractual obligation to provide personal data. However, the transmission of the technically necessary data is a precondition for your browser or terminal to retrieve the website and the scripts. Automated decision-making, including profiling, does not take place.",
        ],
      },
      {
        id: "changes",
        heading: "12. Changes to this policy",
        blocks: ["I update this policy when the website or the legal situation changes. The version published here applies."],
      },
    ],
    updated: "Last updated: December 2026",
    precedence: precedence.en,
  },
};

export const terms: Record<LegalLocale, LegalDocument> = {
  de: {
    title: "Nutzungsbedingungen",
    intro: "Diese Bedingungen gelten für die Nutzung von installer.dev und instl.sh: der Website, der Installationsskripte, der Programmierschnittstelle und der Badges.",
    sections: [
      {
        id: "service",
        heading: "1. Leistung",
        blocks: [
          "installer.dev erzeugt Installationsskripte für öffentliche GitHub-Repositories und zeigt, wie oft sie abgerufen wurden. Der Dienst ist unentgeltlich. Ein Anspruch auf eine bestimmte Verfügbarkeit oder auf bestimmte Funktionen besteht nicht. Ich kann den Dienst jederzeit ändern oder einstellen.",
        ],
      },
      {
        id: "third-party-software",
        heading: "2. Software Dritter",
        blocks: [
          "Die Skripte installieren Software, die Dritte auf GitHub veröffentlichen. Ich prüfe diese Software nicht und mache sie mir nicht zu eigen. Für ihren Inhalt, ihre Lizenz und ihre Sicherheit ist der jeweilige Herausgeber verantwortlich. Bitte installieren Sie nur Software, deren Herausgeber Sie vertrauen.",
          "Die Skripte prüfen, ob eine Datei unverändert so ankommt, wie der Herausgeber sie veröffentlicht hat. Diese Prüfung sagt nichts darüber aus, ob die Software selbst unbedenklich ist.",
        ],
      },
      {
        id: "use",
        heading: "3. Zulässige Nutzung",
        blocks: [
          "Sie dürfen die Skripte, die Programmierschnittstelle und die Badges frei nutzen, auch in eigenen Projekten, Dokumentationen und automatisierten Abläufen. Unzulässig sind Anfragen in einem Umfang, der den Betrieb des Dienstes beeinträchtigt, sowie das gezielte Verfälschen der Installationszahlen. Solche Anfragen kann ich ohne Vorankündigung blockieren.",
        ],
      },
      {
        id: "liability",
        heading: "4. Haftung",
        blocks: [
          "Ich hafte unbeschränkt für Vorsatz und grobe Fahrlässigkeit, für Schäden aus der Verletzung des Lebens, des Körpers oder der Gesundheit sowie nach dem Produkthaftungsgesetz.",
          "Da der Dienst unentgeltlich ist, hafte ich im Übrigen nur für Vorsatz und grobe Fahrlässigkeit (vgl. §§ 521, 599 BGB).",
        ],
      },
      {
        id: "law",
        heading: "5. Anwendbares Recht",
        blocks: [
          "Es gilt das Recht der Bundesrepublik Deutschland. Sind Sie Verbraucher mit gewöhnlichem Aufenthalt in einem anderen Staat, bleiben die zwingenden Verbraucherschutzvorschriften dieses Staates unberührt.",
        ],
      },
    ],
    updated: "Stand: Dezember 2026",
    precedence: precedence.de,
  },
  en: {
    title: "Terms of use",
    intro: "These terms apply to the use of installer.dev and instl.sh: the website, the install scripts, the API and the badges.",
    sections: [
      {
        id: "service",
        heading: "1. Service",
        blocks: [
          "installer.dev generates install scripts for public GitHub repositories and shows how often they were downloaded. The service is free of charge. There is no entitlement to a particular availability or to particular features. I may change or discontinue the service at any time.",
        ],
      },
      {
        id: "third-party-software",
        heading: "2. Third-party software",
        blocks: [
          "The scripts install software that third parties publish on GitHub. I do not review this software and do not adopt it as my own. Its publisher is responsible for its content, its licence and its security. Please install only software whose publisher you trust.",
          "The scripts check that a file arrives unchanged, as its publisher published it. This check says nothing about whether the software itself is harmless.",
        ],
      },
      {
        id: "use",
        heading: "3. Permitted use",
        blocks: [
          "You may use the scripts, the API and the badges freely, including in your own projects, documentation and automated workflows. Requests in a volume that impairs the operation of the service, and deliberate manipulation of the install counts, are not permitted. I may block such requests without notice.",
        ],
      },
      {
        id: "liability",
        heading: "4. Liability",
        blocks: [
          "I am liable without limitation for intent and gross negligence, for damage arising from injury to life, body or health, and under the German Product Liability Act.",
          "Because the service is free of charge, I am otherwise liable only for intent and gross negligence (cf. §§ 521, 599 BGB).",
        ],
      },
      {
        id: "law",
        heading: "5. Governing law",
        blocks: [
          "The law of the Federal Republic of Germany applies. If you are a consumer with your habitual residence in another country, the mandatory consumer protection provisions of that country remain unaffected.",
        ],
      },
    ],
    updated: "Last updated: December 2026",
    precedence: precedence.en,
  },
};
