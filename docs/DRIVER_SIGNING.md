# Trust and cost

The DirectShow COM DLL runs in user mode. It requires administrator registration and should be Authenticode signed along with the desktop executable and installer before distribution. No kernel driver ships here. Keep SmartScreen, Secure Boot, memory integrity and driver enforcement enabled.

A custom kernel audio endpoint would require a separately developed WDK package, hardware compatibility testing, a verified Windows Hardware Developer Program account and Microsoft signing through the applicable dashboard process. Check current Microsoft certificate, attestation and HLK requirements for the target release and distribution channel. Budget separately for certificate issuance, protected signing keys, testing and any third-party cable licence. No trusted production signature is supplied.

Personal Vercel Hobby and Render Free deployment can remain $0/month within their limits. No new database, polling service or paid relay is required. TURN traffic may cost money if configured. Windows distribution costs are independent of hosting.
