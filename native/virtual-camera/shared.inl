#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <initguid.h>
#include <stdint.h>
#define UCASSERT(x) ((void)0)
#define MAX_SHARED_IMAGE_SIZE (3840*2160*8)

// Interface expected by the pinned DirectShow filter. The sender alone creates
// the section. Never interpret dimensions, strides or offsets from another process.
struct SharedImageMemory {
    enum { MAX_CAPNUM=1, RECEIVE_MAX_WAIT=200, Bytes=1280*720*4 };
    enum EFormat { FORMAT_UINT8, FORMAT_FP16_GAMMA, FORMAT_FP16_LINEAR };
    enum EResizeMode { RESIZEMODE_DISABLED, RESIZEMODE_LINEAR };
    enum EMirrorMode { MIRRORMODE_DISABLED, MIRRORMODE_HORIZONTALLY };
    enum EReceiveResult { RECEIVERES_CAPTUREINACTIVE, RECEIVERES_NEWFRAME, RECEIVERES_OLDFRAME };
    using ReceiveCallbackFunc=void(*)(int,int,int,EFormat,EResizeMode,EMirrorMode,int,uint8_t*,void*);
    explicit SharedImageMemory(int) {}
    int GetCapNum(){return 0;}
    EReceiveResult Receive(ReceiveCallbackFunc callback,void* context){
        Sleep(30);
        HANDLE section=OpenFileMappingW(FILE_MAP_READ,FALSE,L"Local\\LensSync.RGBA.v1");
        if(!section) return RECEIVERES_CAPTUREINACTIVE;
        auto pixels=static_cast<uint8_t*>(MapViewOfFile(section,FILE_MAP_READ,0,0,Bytes+8));
        CloseHandle(section);
        if(!pixels) return RECEIVERES_CAPTUREINACTIVE;
        auto stamp=*reinterpret_cast<volatile ULONGLONG*>(pixels);
        bool fresh=stamp && GetTickCount64()-stamp<500;
        if(fresh) callback(1280,720,1280,FORMAT_UINT8,RESIZEMODE_LINEAR,
                           MIRRORMODE_DISABLED,500,pixels+8,context);
        UnmapViewOfFile(pixels);
        return fresh?RECEIVERES_NEWFRAME:RECEIVERES_CAPTUREINACTIVE;
    }
};
