(()=>{
  let sink
  window.routeLensSyncAudio=async()=>{
    if(sink){
      sink.pause()
      sink.srcObject=null
      sink=null
      alert('Microphone routing stopped.')
      return
    }
    try{
      const stream=document.querySelector('.deck video')?.srcObject
      if(!stream?.getAudioTracks().length)throw Error('Connect with Share microphone enabled.')
      let output
      if(navigator.mediaDevices.selectAudioOutput) output=await navigator.mediaDevices.selectAudioOutput()
      else {
        if(!confirm('To list playback devices, allow brief local microphone access. Local audio is never forwarded.'))return
        const permission=await navigator.mediaDevices.getUserMedia({audio:true})
        try {
          const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audiooutput' && !['default','communications'].includes(d.deviceId))
          const selection=prompt('Choose the virtual cable playback number:\n'+devices.map((d,i)=>(i+1)+' '+d.label).join('\n'))
          output=devices[Number(selection)-1]
          if(!output)return
        } finally {permission.getTracks().forEach(t=>t.stop())}
      }
      const audio=new Audio()
      await audio.setSinkId(output.deviceId)
      audio.srcObject=new MediaStream(stream.getAudioTracks())
      await audio.play()
      sink=audio
      alert('Sending to '+output.label+'. Click Route microphone again to stop.')
    }catch(e){alert('Choose the playback side of a signed virtual cable. '+e.message)}
  }
})()
