const imprintUrl = "https://api.mjw.dev/imprint";

export interface Imprint {
  name: string;
  street: string;
  postalCode: string;
  city: string;
  /** ISO 3166-1 alpha-2, so each language can name the country itself. */
  countryCode: string;
  email: string;
  businessIdentificationNumber: string;
}

function text(value: unknown, path: string): string {
  if (typeof value !== "string" || value === "") throw new Error(`imprint: ${path} is not a string`);
  return value;
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null) throw new Error(`imprint: ${path} is not an object`);
  return value as Record<string, unknown>;
}

export function parseImprint(body: unknown): Imprint {
  const root = record(body, "imprint");
  const address = record(root.address, "address");
  const contact = record(root.contact, "contact");
  const legal = record(root.legal, "legal");
  const countryCode = text(address.countryCode, "address.countryCode");
  if (!/^[A-Z]{2}$/.test(countryCode)) throw new Error("imprint: address.countryCode is not a country code");
  return {
    name: text(root.name, "name"),
    street: `${text(address.street, "address.street")} ${text(address.number, "address.number")}`,
    postalCode: text(address.postalCode, "address.postalCode"),
    city: text(address.city, "address.city"),
    countryCode,
    email: text(contact.email, "contact.email"),
    businessIdentificationNumber: text(legal.businessIdentificationNumber, "legal.businessIdentificationNumber"),
  };
}

/** The operator's details from the imprint API, the single source for name, address and email. */
export async function getImprint(): Promise<Imprint> {
  const response = await fetch(imprintUrl, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`imprint: ${imprintUrl} returned ${response.status}`);
  return parseImprint(await response.json());
}

export function addressLines(imprint: Imprint, locale: string): string[] {
  const country = new Intl.DisplayNames([locale], { type: "region" }).of(imprint.countryCode);
  return [imprint.street, `${imprint.postalCode} ${imprint.city}`, country ?? imprint.countryCode];
}
