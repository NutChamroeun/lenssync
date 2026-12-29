#include <dshow.h>
#include <wrl/client.h>
#include <cstdio>
using Microsoft::WRL::ComPtr;

#define CHECK(call) do { HRESULT result=(call); if(result!=S_OK){ \
    fprintf(stderr,"%s failed 0x%08lx\n",#call,result);return 1; } } while(false)

// Sample Grabber is available via COM on desktop Windows. Its legacy header
// is absent from recent SDKs. Declare the prefix of the documented interface.
#include <vector>
struct __declspec(uuid("6B652FFF-11FE-4FCE-92AD-0266B5D7C78F")) Grab : IUnknown {
    virtual HRESULT STDMETHODCALLTYPE SetOneShot(BOOL) = 0;
    virtual HRESULT STDMETHODCALLTYPE SetMediaType(const AM_MEDIA_TYPE*) = 0;
    virtual HRESULT STDMETHODCALLTYPE GetConnectedMediaType(AM_MEDIA_TYPE*) = 0;
    virtual HRESULT STDMETHODCALLTYPE SetBufferSamples(BOOL) = 0;
    virtual HRESULT STDMETHODCALLTYPE GetCurrentBuffer(long*,long*) = 0;
};
int frames(IBaseFilter* camera) {
    constexpr DWORD bytes=1280*720*4;
    HANDLE section=CreateFileMappingW(INVALID_HANDLE_VALUE,nullptr,PAGE_READWRITE,0,bytes+8,L"Local\\LensSync.RGBA.v1");
    if(!section || GetLastError()==ERROR_ALREADY_EXISTS) return 5;
    auto base=static_cast<BYTE*>(MapViewOfFile(section,FILE_MAP_WRITE,0,0,bytes+8));
    // Keep the named section open for readers, just like the WPF host.
    if(!base) return 6;
    ComPtr<IGraphBuilder> graph;
    ComPtr<ICaptureGraphBuilder2> builder;
    CHECK(CoCreateInstance(CLSID_FilterGraph,nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&graph)));
    CHECK(CoCreateInstance(CLSID_CaptureGraphBuilder2,nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&builder)));
    CHECK(builder->SetFiltergraph(graph.Get()));
    CHECK(graph->AddFilter(camera,L"Phone"));
    CLSID grabId, nullId;
    CHECK(CLSIDFromString(L"{C1F400A0-3F08-11D3-9F0B-006008039E37}",&grabId));
    CHECK(CLSIDFromString(L"{C1F400A4-3F08-11D3-9F0B-006008039E37}",&nullId));
    ComPtr<IBaseFilter> grabber, sink;
    CHECK(CoCreateInstance(grabId,nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&grabber)));
    CHECK(CoCreateInstance(nullId,nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&sink)));
    CHECK(graph->AddFilter(grabber.Get(),L"Read pixels"));
    CHECK(graph->AddFilter(sink.Get(),L"Discard"));
    ComPtr<Grab> capture;
    CHECK(grabber.As(&capture));
    AM_MEDIA_TYPE type{};
    type.majortype=MEDIATYPE_Video;
    type.subtype=MEDIASUBTYPE_RGB24;
    CHECK(capture->SetMediaType(&type));
    CHECK(capture->SetBufferSamples(TRUE));
    CHECK(builder->RenderStream(&PIN_CATEGORY_CAPTURE,&MEDIATYPE_Video,camera,grabber.Get(),sink.Get()));
    ComPtr<IMediaControl> control;
    CHECK(graph.As(&control));
    if(FAILED(control->Run())) return 7;
    int matched=0;
    for(BYTE color : {37, 203}){
        memset(base+8,color,bytes);
        bool seen=false;
        for(int attempt=0;attempt<50 && !seen;attempt++){
            *reinterpret_cast<volatile ULONGLONG*>(base)=GetTickCount64();
            Sleep(60);
            long size=0;
            HRESULT read=capture->GetCurrentBuffer(&size,nullptr);
            if(FAILED(read) || size<100) {
                if(attempt==49) printf("GetCurrentBuffer size %ld hr %08lx\n",size,read);
                continue;
            }
            std::vector<long> data((size+3)/4);
            if(FAILED(capture->GetCurrentBuffer(&size,data.data()))) continue;
            auto pixels=reinterpret_cast<BYTE*>(data.data());
            if(attempt==49) printf("expected %u, RGB24 sample %u, size %ld\n",color,pixels[size/2],size);
            seen=true;
            for(long i=30;i<size-30;i+=983) if(abs(int(pixels[i])-color)>2) {seen=false; break;}
        }
        if(seen) ++matched;
    }
    control->Stop();
    UnmapViewOfFile(base);
    CloseHandle(section);
    printf("Received %d of 2 synthetic grayscale frames through DirectShow\n",matched);
    return matched==2?0:8;
}

int probe() {
    ComPtr<ICreateDevEnum> devices;
    CHECK(CoCreateInstance(CLSID_SystemDeviceEnum,nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&devices)));
    ComPtr<IEnumMoniker> cameras;
    CHECK(devices->CreateClassEnumerator(CLSID_VideoInputDeviceCategory,&cameras,0));
    ComPtr<IMoniker> camera;
    while(cameras->Next(1,camera.ReleaseAndGetAddressOf(),nullptr)==S_OK){
        ComPtr<IPropertyBag> props;
        CHECK(camera->BindToStorage(nullptr,nullptr,IID_PPV_ARGS(&props)));
        VARIANT name{};
        CHECK(props->Read(L"FriendlyName",&name,nullptr));
        bool found=name.vt==VT_BSTR && wcscmp(name.bstrVal,L"LensSync Virtual Camera")==0;
        VariantClear(&name);
        if(!found) continue;
        ComPtr<IBaseFilter> filter;
        CHECK(camera->BindToObject(nullptr,nullptr,IID_PPV_ARGS(&filter)));
        ComPtr<IEnumPins> pins;
        CHECK(filter->EnumPins(&pins));
        ComPtr<IPin> pin;
        CHECK(pins->Next(1,&pin,nullptr));
        PIN_DIRECTION direction;
        CHECK(pin->QueryDirection(&direction));
        if(direction!=PINDIR_OUTPUT) return 2;
        ComPtr<IAMStreamConfig> config;
        CHECK(pin.As(&config));
        int count=0,size=0;
        CHECK(config->GetNumberOfCapabilities(&count,&size));
        printf("LensSync Virtual Camera enumerated with %d media types\n",count);
        return count>0?frames(filter.Get()):3;
    }
    return 4;
}

int main(){
    CHECK(CoInitializeEx(nullptr,COINIT_MULTITHREADED));
    int status=probe();
    CoUninitialize();
    return status;
}
