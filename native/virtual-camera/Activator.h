// Adapted from VCamSample, copyright Simon Mourier. See LICENSE-VCamSample.txt.
#pragma once

struct Activator : winrt::implements<Activator, CBaseAttributes<IMFActivate>>
{
public:
    // IMFActivate
    STDMETHOD(ActivateObject(REFIID riid, void** ppv));
    STDMETHOD(ShutdownObject)();
    STDMETHOD(DetachObject)();

public:
    Activator()
    {
    }

    HRESULT Initialize();

private:

private:
    winrt::com_ptr<MediaSource> _source;
};
