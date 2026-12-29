import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

void main()=>runApp(MaterialApp(title:'LensSync',debugShowCheckedModeBanner:false,
 theme:ThemeData(colorScheme:ColorScheme.fromSeed(seedColor:const Color(0xff526bff),brightness:Brightness.dark),scaffoldBackgroundColor:const Color(0xff090e1e),useMaterial3:true),
 home:const StudioPhone()));

class Pair {
  final String address, fingerprint, ticket;
  Pair(this.address,this.fingerprint,this.ticket);
  static Pair? parse(String code){
    final parts=code.split('|');
    if(parts.length!=4 || parts.first!='LS1' ||
      !RegExp(r'^[0-9a-f]{64}$').hasMatch(parts[2]) ||
      !RegExp(r'^[0-9a-f]{64}$').hasMatch(parts[3]))return null;
    final ip=InternetAddress.tryParse(parts[1]);
    if(ip==null || ip.type!=InternetAddressType.IPv4)return null;
    final b=ip.rawAddress;
    if(!(b[0]==10 || b[0]==192 && b[1]==168 || b[0]==172 && b[1]>=16 && b[1]<=31))return null;
    return Pair(ip.address,parts[2],parts[3]);
  }
}

class StudioPhone extends StatefulWidget{
  const StudioPhone({super.key});
  @override State<StudioPhone> createState()=>PhoneState();
}

class PhoneState extends State<StudioPhone> with WidgetsBindingObserver{
  final video=RTCVideoRenderer();
  late final Future<void> initialized;
  MobileScannerController? scanner;
  Pair? pair;
  SecureSocket? socket;
  RTCPeerConnection? peer;
  MediaStream? media;
  RTCDataChannel? channel;
  bool front=false,mic=false,active=false,live=false,paused=false,torch=false,flash=false,scanned=false;
  int height=720, fps=30, generation=0;
  String status='Connect to the same Wi-Fi as your computer.';
  Timer? watchdog, expiry;
  RawDatagramSocket? receiver;
  String? invite;
  List<String> addresses=[];
  int inviteGeneration=0;
  void closeInvite(){
    inviteGeneration++; receiver?.close();receiver=null;invite=null;expiry?.cancel();
  }
  Future<void> showCode([String? selected])async{
    closeInvite();
    final attempt=inviteGeneration;
    try{
      final interfaces=await NetworkInterface.list(type:InternetAddressType.IPv4);
      final ips=interfaces.expand((i)=>i.addresses).map((ip)=>ip.address).where((ip)=>Pair.parse('LS1|$ip|'+('a'*64)+'|'+('b'*64))!=null).toList();
      if(!mounted||attempt!=inviteGeneration)return;
      if(ips.isEmpty)throw const SocketException('No local network');
      final ip=selected??ips.first;
      final rng=Random.secure();
      final bytes=List<int>.generate(32,(_)=>rng.nextInt(256));
      final key=bytes.map((v)=>v.toRadixString(16).padLeft(2,'0')).join();
      final udp=await RawDatagramSocket.bind(InternetAddress(ip),47330);
      if(!mounted||attempt!=inviteGeneration){udp.close();return;}
      receiver=udp;
      setState((){addresses=ips;invite='LSP1|$ip|$key';status='Select Scan phone QR on the PC. Code expires in two minutes.';});
      expiry=Timer(const Duration(minutes:2),(){if(mounted){closeInvite();setState(()=>status='Code expired. Try again.');}});
      udp.listen((event){
        if(event!=RawSocketEvent.read || attempt!=inviteGeneration)return;
        final d=udp.receive();
        if(d==null||d.data.length>180)return;
        final parts=ascii.decode(d.data,allowInvalid:true).split('|');
        if(parts.any((part)=>part.codeUnits.any((x)=>x>127))||parts.length!=4||parts[0]!='LSR1'||parts[1]!=d.address.address)return;
        final expected=Hmac(sha256,bytes).convert(ascii.encode(parts.take(3).join('|'))).toString();
        if(parts[3]!=expected)return;
        final result=Pair.parse('LS1|${parts[1]}|${parts[2]}|$key');
        if(result==null)return;
        closeInvite();
        if(mounted)setState((){pair=result;status='Confirm this is your computer.';});
      },onError:(Object _){if(mounted&&attempt==inviteGeneration){closeInvite();setState(()=>status='Check local network access.');}});
    }catch(_){if(mounted&&attempt==inviteGeneration)setState(()=>status='Join a private Wi-Fi network or use Scan QR Code.');}
  }
  @override void initState(){
    super.initState(); WidgetsBinding.instance.addObserver(this);
    initialized=video.initialize();
  }
  @override void didChangeAppLifecycleState(AppLifecycleState state){
    if(state==AppLifecycleState.paused && active)end('Sharing stopped in the background.');
  }
  @override void dispose(){
    WidgetsBinding.instance.removeObserver(this);
    closeInvite();clear(); scanner?.dispose(); video.dispose(); super.dispose();
  }
  void clear(){
    generation++; watchdog?.cancel();
    socket?.destroy();socket=null;
    channel?.close();channel=null;
    peer?.close();peer?.dispose();peer=null;
    if(media!=null)video.srcObject=null;
    for(final t in media?.getTracks()??<MediaStreamTrack>[]){t.stop();}
    media?.dispose();media=null;WakelockPlus.disable();
    active=live=paused=torch=flash=false;
  }
  void end(String message){
    clear();
    if(mounted)setState((){pair=null;status=message;});
  }
  Future<void> finishScan(Pair? result)async{
    if(scanned)return;
    scanned=true;
    final old=scanner;
    await old?.stop();
    if(!mounted)return;
    setState((){scanner=null;pair=result;status=result==null?'Ready to scan':'Only start if this is your computer.';});
    await old?.dispose();
    if(result!=null)HapticFeedback.mediumImpact();
  }
  Future<void> start()async{
    if(active||pair==null)return;
    final target=pair!;
    final id=++generation;
    bool valid()=>mounted&&id==generation;
    void fail(String message){if(valid())end(message);}
    setState((){active=true;status='Checking the computer…';});
    watchdog=Timer(const Duration(seconds:45),()=>fail('Connection timed out. Refresh the PC code.'));
    try{
      await initialized;
      if(!valid())return;
      bool trusted(X509Certificate c)=>sha256.convert(c.der).toString()==target.fingerprint;
      final s=await SecureSocket.connect(target.address,47329,timeout:const Duration(seconds:8),
        context:SecurityContext(withTrustedRoots:false),onBadCertificate:trusted);
      if(!valid()||s.peerCertificate==null||!trusted(s.peerCertificate!)){
        s.destroy();fail('Could not verify the computer.');return;
      }
      socket=s;
      void send(Map<String,dynamic> value){if(valid())s.writeln(jsonEncode(value));}
      s.done.catchError((Object _){fail('Connection closed. Scan again.');});
      send({'type':'join','ticket':target.ticket});
      final lines=s.cast<List<int>>().transform(utf8.decoder).transform(const LineSplitter());
      bool answered=false;
      final pending=<RTCIceCandidate>[];
      Future<void> offer(RTCPeerConnection pc,bool restart)async{
        final desc=await pc.createOffer({'iceRestart':restart});
        await pc.setLocalDescription(desc);
        send({'type':'offer','sdp':desc.sdp});
      }
      await for(final line in lines){
        if(!valid())return;
        if(line.length>65536)throw const FormatException();
        final msg=jsonDecode(line) as Map<String,dynamic>;
        if(msg['type']=='ready' && peer==null){
          setState(()=>status='Allow camera access to share.');
          final stream=await navigator.mediaDevices.getUserMedia({'audio':mic,'video':{
            'facingMode':front?'user':'environment','width':(height*16/9).round(),'height':height,'frameRate':fps}});
          if(!valid()){for(final t in stream.getTracks()){await t.stop();}await stream.dispose();return;}
          media=stream;video.srcObject=stream;
          final pc=await createPeerConnection({'iceServers':[],'sdpSemantics':'unified-plan'});
          if(!valid()){await pc.close();return;}
          peer=pc;
          pc.onIceCandidate=(c){if(c.candidate!=null)send({'type':'candidate','candidate':c.toMap()});};
          pc.onConnectionState=(state){
            if(!valid())return;
            if(state==RTCPeerConnectionState.RTCPeerConnectionStateConnected){
              watchdog?.cancel();setState((){live=true;status='LIVE • '+target.address;});
            }else if(state==RTCPeerConnectionState.RTCPeerConnectionStateDisconnected || state==RTCPeerConnectionState.RTCPeerConnectionStateFailed){
              setState((){live=false;status='Reconnecting…';});
              watchdog?.cancel();watchdog=Timer(const Duration(seconds:25),()=>fail('Connection lost. Scan again.'));
            }
          };
          for(final track in stream.getTracks()){await pc.addTrack(track,stream);}
          final dc=await pc.createDataChannel('session',RTCDataChannelInit());
          if(!valid()){await dc.close();return;}
          channel=dc;
          dc.onMessage=(m){if(!m.isBinary && m.text=='end')fail('Computer disconnected.');};
          WakelockPlus.enable();
          setState(()=>status='Connecting locally…');
          await offer(pc,false);
          try{final available=await stream.getVideoTracks().first.hasTorch();if(valid())setState(()=>flash=available);}catch(_){}
        }else if(msg['type']=='answer'){
          await peer!.setRemoteDescription(RTCSessionDescription(msg['sdp'],'answer'));
          answered=true;
          for(final candidate in pending){await peer!.addCandidate(candidate);}
          pending.clear();
        }else if(msg['type']=='candidate'){
          final c=msg['candidate'];
          final candidate=RTCIceCandidate(c['candidate'],c['sdpMid'],c['sdpMLineIndex']);
          if(answered){await peer!.addCandidate(candidate);}else{pending.add(candidate);}
        }else if(msg['type']=='restart'){
          answered=false;await offer(peer!,true);
        }else{fail('Session ended. Scan a fresh code.');return;}
      }
      fail('Session ended. Scan again.');
    }on SocketException{fail('Check Wi-Fi, local network permission and the Windows private firewall.');}
    catch(_){fail('Could not connect. Check permissions and scan a fresh code.');}
  }
  Future<void> switchLens()async{
    try{
      final lens=media!.getVideoTracks().first;
      await Helper.switchCamera(lens);
      if(mounted&&active)setState((){front=!front;torch=false;});
      final available=await lens.hasTorch();
      if(mounted&&active)setState(()=>flash=available);
    }catch(_){if(mounted)setState(()=>status='Switch unavailable');}
  }
  @override Widget build(BuildContext context){
    final scan=scanner;
    if(scan!=null)return Scaffold(appBar:AppBar(title:const Text('Scan computer code'),leading:IconButton(icon:const Icon(Icons.close),onPressed:()=>finishScan(null)),actions:[
      IconButton(onPressed:scan.toggleTorch,icon:const Icon(Icons.flashlight_on)),
      IconButton(onPressed:scan.switchCamera,icon:const Icon(Icons.cameraswitch))]),
      body:Stack(children:[MobileScanner(controller:scan,onDetect:(capture){
        for(final item in capture.barcodes){
          final found=Pair.parse(item.rawValue??'');
          if(found!=null){finishScan(found);return;}
        }
        if(mounted)setState(()=>status='Use a LensSync Desktop direct pairing code.');
      }),Center(child:IgnorePointer(child:Container(width:265,height:265,decoration:BoxDecoration(border:Border.all(color:Colors.lightBlueAccent,width:4),borderRadius:BorderRadius.circular(28))))),
      Align(alignment:Alignment.bottomCenter,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Text(status))))]));
    return Scaffold(body:SafeArea(child:Center(child:SingleChildScrollView(padding:const EdgeInsets.all(22),child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:520),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
      Row(mainAxisAlignment:MainAxisAlignment.center,children:[Image.asset('logo.png',width:44),const SizedBox(width:12),const Text('LensSync',style:TextStyle(fontSize:26,fontWeight:FontWeight.bold))]),
      const SizedBox(height:22),
      if(!active&&pair==null&&invite==null)const Text('Your phone.\nYour webcam.\nAnywhere.',textAlign:TextAlign.center,style:TextStyle(fontSize:40,fontWeight:FontWeight.bold)),
      if(active&&media!=null)ClipRRect(borderRadius:BorderRadius.circular(22),child:SizedBox(height:MediaQuery.sizeOf(context).height*.52,child:RTCVideoView(video,mirror:front))),
      Padding(padding:const EdgeInsets.symmetric(vertical:22),child:Text(status,textAlign:TextAlign.center,style:TextStyle(color:live?Colors.greenAccent:Colors.white70,fontSize:17))),
      if(invite!=null)...[
        Center(child:QrImageView(data:invite!,size:270,backgroundColor:Colors.white,padding:const EdgeInsets.all(18))),
        if(addresses.length>1)DropdownButton<String>(value:invite!.split('|')[1],items:addresses.map((ip)=>DropdownMenuItem(value:ip,child:Text(ip))).toList(),onChanged:(ip)=>showCode(ip)),
        TextButton(onPressed:(){closeInvite();setState(()=>status='Ready to pair.');},child:const Text('Cancel'))],
      if(pair==null&&invite==null)FilledButton.icon(onPressed:()=>setState((){closeInvite();scanned=false;scanner=MobileScannerController();status='Point at the QR on your PC.';}),icon:const Icon(Icons.qr_code_scanner),label:const Padding(padding:EdgeInsets.all(16),child:Text('Scan QR Code'))),
      if(pair==null&&invite==null)TextButton.icon(onPressed:()=>showCode(),icon:const Icon(Icons.qr_code),label:const Text('Show my QR code')),
      if(pair!=null&&!active)...[
        Text('Computer • '+pair!.address),
        SwitchListTile(title:const Text('Front camera'),value:front,onChanged:(v)=>setState(()=>front=v)),
        SwitchListTile(title:const Text('Share microphone'),value:mic,onChanged:(v)=>setState(()=>mic=v)),
        Row(mainAxisAlignment:MainAxisAlignment.spaceAround,children:[
          DropdownButton<int>(value:height,items:[480,720,1080,2160].map((n)=>DropdownMenuItem(value:n,child:Text('${n}p'))).toList(),onChanged:(v)=>setState(()=>height=v!)),
          DropdownButton<int>(value:fps,items:[30,60].map((n)=>DropdownMenuItem(value:n,child:Text('$n fps'))).toList(),onChanged:(v)=>setState(()=>fps=v!))]),
        FilledButton(onPressed:start,child:const Text('Start Camera')),
        TextButton(onPressed:()=>end('Ready to pair.'),child:const Text('Cancel'))],
      if(active)...[
        if(media!=null)Wrap(alignment:WrapAlignment.center,children:[
          IconButton(onPressed:switchLens,icon:const Icon(Icons.cameraswitch)),
          IconButton(onPressed:()=>setState((){paused=!paused;media!.getVideoTracks().first.enabled=!paused;}),icon:Icon(paused?Icons.videocam_off:Icons.videocam)),
          if(media!.getAudioTracks().isNotEmpty)IconButton(onPressed:()=>setState((){mic=!mic;media!.getAudioTracks().first.enabled=mic;}),icon:Icon(mic?Icons.mic:Icons.mic_off)),
          if(flash)IconButton(onPressed:()async{try{await media!.getVideoTracks().first.setTorch(!torch);if(mounted)setState(()=>torch=!torch);}catch(_){}},icon:Icon(torch?Icons.flash_on:Icons.flash_off))]),
        FilledButton(style:FilledButton.styleFrom(backgroundColor:Colors.red.shade800,foregroundColor:Colors.white),onPressed:()=>end('Sharing stopped.'),child:const Text('Stop sharing'))]
    ]))))));
  }
}
