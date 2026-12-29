"""Generate stock platform files outside the tracked app sources."""
import pathlib, shutil, subprocess, plistlib
root=pathlib.Path(__file__).resolve().parent
out=root.parent/'out'/'phone'
out.parent.mkdir(exist_ok=True)
subprocess.run(['flutter','create','--no-pub','--platforms=android,ios','--org','com.lenssync','--project-name','lenssync',str(out)],check=True)
for name in ('pubspec.yaml','main.dart'):
    shutil.copy(root/name,out/('lib/main.dart' if name.endswith('dart') else name))
shutil.copy(root.parent/'frontend/public/icons/icon-512.png',out/'logo.png')
manifest=out/'android/app/src/main/AndroidManifest.xml'
permissions=['INTERNET','CAMERA','RECORD_AUDIO','MODIFY_AUDIO_SETTINGS','ACCESS_NETWORK_STATE','CHANGE_NETWORK_STATE','WAKE_LOCK']
text=manifest.read_text().replace('android:label="lenssync"','android:label="LensSync"')
manifest.write_text(text.replace('<application', ''.join('<uses-permission android:name="android.permission.'+p+'"/>\n' for p in permissions)+'<application',1))
gradle=out/'android/app/build.gradle.kts'
gradle.write_text(gradle.read_text().replace('minSdk = flutter.minSdkVersion','minSdk = 24').replace('release {','release {\n            isMinifyEnabled = false\n            isShrinkResources = false'))
for path in (out/'android/app/src/main/res').glob('mipmap-*/ic_launcher.png'):
    shutil.copy(out/'logo.png',path)
info=out/'ios/Runner/Info.plist'
config=plistlib.loads(info.read_bytes())
config.update(CFBundleDisplayName='LensSync',NSCameraUsageDescription='Scan the PC code and share your camera when you tap Start.',NSMicrophoneUsageDescription='Send sound to your paired PC when enabled.',NSLocalNetworkUsageDescription='Connect to LensSync Desktop over Wi-Fi.',NSBonjourServices=['_webrtc._udp'])
info.write_bytes(plistlib.dumps(config))
if shutil.which('sips'):
    for path in (out/'ios/Runner/Assets.xcassets/AppIcon.appiconset').glob('*.png'):
        size=int(subprocess.check_output(['sips','-g','pixelWidth',path],text=True).split()[-1])
        subprocess.run(['sips','-z',str(size),str(size),out/'logo.png','--out',path],check=True)
subprocess.run(['flutter','pub','get'],cwd=out,check=True)
