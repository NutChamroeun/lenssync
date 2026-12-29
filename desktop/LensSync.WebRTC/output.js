(()=>{
  const bridge=window.chrome.webview
  const canvas=document.createElement('canvas')
  canvas.width=1280
  canvas.height=720
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  let pixels,ready=false,timer,last=0
  function stop(){
    clearInterval(timer)
    if(pixels)bridge.releaseBuffer(pixels.buffer)
    pixels=null
  }
  bridge.addEventListener('message',e=>{
    if(e.data==='stop')stop()
    if(e.data==='next')ready=true
  })
  bridge.addEventListener('sharedbufferreceived',e=>{
    stop()
    pixels=new Uint8Array(e.getBuffer())
    ready=true
    timer=setInterval(()=>{
      const v=document.querySelector('.deck video')
      if(!ready||!v?.srcObject?.active||!v.videoWidth||v.readyState<2)return
      const now=performance.now()
      if(now-last<1000/(Number(v.dataset.fps)||30)-3)return
      last=now
      const angle=parseInt(v.style.rotate,10)||0
      const fit=v.dataset.fit==='cover'?Math.max:Math.min
      const scale=(Number(v.dataset.zoom)||1)*(angle%180 ? fit(1280/v.videoHeight,720/v.videoWidth) : fit(1280/v.videoWidth,720/v.videoHeight))
      ctx.fillStyle='black'
      ctx.fillRect(0,0,1280,720)
      ctx.save()
      ctx.translate(640,360)
      ctx.scale(1,-1) // DirectShow positive-height RGB bitmaps are bottom-up.
      ctx.rotate(angle*Math.PI/180)
      ctx.scale(v.style.transform.includes('scaleX(-1)')?-scale:scale,scale)
      ctx.filter=v.style.filter||"none"
      ctx.drawImage(v,-v.videoWidth/2,-v.videoHeight/2)
      ctx.restore()
      pixels.set(ctx.getImageData(0,0,1280,720).data)
      ready=false
      bridge.postMessage('frame')
    },33)
  })
})()
