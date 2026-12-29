// Integration probe for the installed x64 COM source. The test harness owns
// the other end of the pipe and sends solid red RGBA. No camera is accessed.
#include "pch.h"
#include <cstdio>

#define CHECK_HR(expression) do { const auto hr = (expression); if (FAILED(hr)) { \
    std::fprintf(stderr, "line %d: %s (0x%08lx)\n", __LINE__, #expression, hr); return hr; } } while(0)

static HRESULT Next(IMFMediaEventGenerator* generator, MediaEventType expected, IUnknown** object) {
    for (int i=0; i<8; ++i) {
        wil::com_ptr_nothrow<IMFMediaEvent> event;
        CHECK_HR(generator->GetEvent(MF_EVENT_FLAG_NO_WAIT, &event));
        MediaEventType type;
        CHECK_HR(event->GetType(&type));
        if (type != expected) continue;
        wil::unique_prop_variant data;
        CHECK_HR(event->GetValue(&data));
        if (data.vt != VT_UNKNOWN || !data.punkVal) return E_UNEXPECTED;
        return data.punkVal->QueryInterface(IID_PPV_ARGS(object));
    }
    return E_FAIL;
}

static HRESULT Capture(bool nv12) {
    CLSID id{};
    CHECK_HR(CLSIDFromString(L"{761E0D51-B679-4563-85AD-A639C04C29D2}", &id));
    wil::com_ptr_nothrow<IMFActivate> activation;
    CHECK_HR(CoCreateInstance(id, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&activation)));
    wil::com_ptr_nothrow<IMFMediaSource> source;
    CHECK_HR(activation->ActivateObject(IID_PPV_ARGS(&source)));
    wil::com_ptr_nothrow<IMFSampleAllocatorControl> control;
    CHECK_HR(source->QueryInterface(IID_PPV_ARGS(&control)));
    wil::com_ptr_nothrow<IMFVideoSampleAllocatorEx> allocator;
    CHECK_HR(MFCreateVideoSampleAllocatorEx(IID_PPV_ARGS(&allocator)));
    CHECK_HR(control->SetDefaultAllocator(0, allocator.get()));
    wil::com_ptr_nothrow<IMFPresentationDescriptor> presentation;
    CHECK_HR(source->CreatePresentationDescriptor(&presentation));
    CHECK_HR(presentation->SelectStream(0));
    BOOL selected;
    wil::com_ptr_nothrow<IMFStreamDescriptor> descriptor;
    CHECK_HR(presentation->GetStreamDescriptorByIndex(0, &selected, &descriptor));
    wil::com_ptr_nothrow<IMFMediaTypeHandler> handler;
    wil::com_ptr_nothrow<IMFMediaType> type;
    CHECK_HR(descriptor->GetMediaTypeHandler(&handler));
    CHECK_HR(handler->GetMediaTypeByIndex(nv12 ? 1 : 0, &type));
    CHECK_HR(handler->SetCurrentMediaType(type.get()));
    PROPVARIANT position{};
    CHECK_HR(source->Start(presentation.get(), nullptr, &position));
    wil::com_ptr_nothrow<IUnknown> item;
    CHECK_HR(Next(source.get(), MENewStream, &item));
    wil::com_ptr_nothrow<IMFMediaStream> stream;
    CHECK_HR(item->QueryInterface(IID_PPV_ARGS(&stream)));
    CHECK_HR(stream->RequestSample(nullptr));
    item.reset();
    CHECK_HR(Next(stream.get(), MEMediaSample, &item));
    wil::com_ptr_nothrow<IMFSample> sample;
    CHECK_HR(item->QueryInterface(IID_PPV_ARGS(&sample)));
    wil::com_ptr_nothrow<IMFMediaBuffer> buffer;
    CHECK_HR(sample->GetBufferByIndex(0, &buffer));
    BYTE* data;
    DWORD length;
    CHECK_HR(buffer->Lock(&data, nullptr, &length));
    const bool red = nv12 ? length >= 1280*720*3/2 && data[0]==82 && data[1280*720]==90
                          : length >= 1280*720*4 && data[0]==0 && data[1]==0 && data[2]==255;
    CHECK_HR(buffer->Unlock());
    CHECK_HR(source->Stop());
    CHECK_HR(source->Shutdown());
    CHECK_HR(red ? S_OK : E_FAIL);
    return S_OK;
}

int main(int argc, char**) {
    CHECK_HR(CoInitializeEx(nullptr, COINIT_MULTITHREADED));
    CHECK_HR(MFStartup(MF_VERSION));
    auto hr = Capture(argc > 1);
    MFShutdown();
    CoUninitialize();
    return FAILED(hr) ? 1 : 0;
}
