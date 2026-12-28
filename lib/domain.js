// "WWW.Example.com." -> "example.com": the form domains are stored and compared
// in. No imports, so code that runs without a database can use it.
export function normalizeDomain(domain) {
  return String(domain).trim().toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
}
