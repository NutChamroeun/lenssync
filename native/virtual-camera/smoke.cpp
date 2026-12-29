#include <dshow.h>
#include <wrl/client.h>
#include <cstdio>
using Microsoft::WRL::ComPtr;

#define CHECK(call) do { HRESULT result=(call); if(result!=S_OK){ \
    fprintf(stderr,"%s failed 0x%08lx\n",#call,result);return 1; } } while(false)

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
        return count>0?0:3;
    }
    return 4;
}

int main(){
    CHECK(CoInitializeEx(nullptr,COINIT_MULTITHREADED));
    int status=probe();
    CoUninitialize();
    return status;
}
