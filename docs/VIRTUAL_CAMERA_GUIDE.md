# Virtual camera preview

The x64 DirectShow filter adapts the MIT-licensed [UnityCapture filter](https://github.com/schellingb/UnityCapture/tree/3ed54c325e0ad71afcf4f246c07e5e17b3d7f2d2) at build time with separate COM identifiers. See native/virtual-camera/NOTICE.txt. Review all upstream source and licensing before redistribution.

Start virtual camera after pairing. Select LensSync Virtual Camera in a compatible 64-bit DirectShow application. WebView2 samples the incoming video into a 1280×720 RGBA surface at up to 30 fps. The filter reads a session-local mapping and ignores frames older than 500 ms. There is no Media Foundation registration, 32-bit build or guarantee of visibility in sandboxed clients.

The mapping uses Windows default object security and a fixed session name. Any process with matching access can read or spoof frames. Only use on a trusted account. Concurrent reads can tear. Review ACLs and synchronization before production. Stop output when changing phones.
