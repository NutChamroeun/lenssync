// Adapted from VCamSample, copyright Simon Mourier. See LICENSE-VCamSample.txt.
#pragma once

template <class IFACE = IMFAttributes>
struct CBaseAttributes : public IFACE
{
protected:
    wil::com_ptr_nothrow<IMFAttributes> _attributes;
    CBaseAttributes()
    {
        THROW_IF_FAILED(MFCreateAttributes(&_attributes, 0));
    }

public:
    STDMETHODIMP GetItem(REFGUID guidKey, PROPVARIANT* value)
    {
        RETURN_HR_IF(E_INVALIDARG, !value);
        assert(_attributes);
        auto hr = _attributes->GetItem(guidKey, value);
        return hr;
    }

    STDMETHODIMP GetItemType(REFGUID guidKey, MF_ATTRIBUTE_TYPE* pType)
    {
        RETURN_HR_IF(E_INVALIDARG, !pType);
        *pType = (MF_ATTRIBUTE_TYPE)0;
        assert(_attributes);
        auto hr = _attributes->GetItemType(guidKey, pType);
        return hr;
    }

    STDMETHODIMP CompareItem(REFGUID guidKey, REFPROPVARIANT Value, BOOL* pbResult)
    {
        RETURN_HR_IF(E_INVALIDARG, !pbResult);
        assert(_attributes);
        return _attributes->CompareItem(guidKey, Value, pbResult);
    }

    STDMETHODIMP Compare(IMFAttributes* pTheirs, MF_ATTRIBUTES_MATCH_TYPE MatchType, BOOL* pbResult)
    {
        RETURN_HR_IF(E_INVALIDARG, !pTheirs || !pbResult);
        assert(_attributes);
        return _attributes->Compare(pTheirs, MatchType, pbResult);
    }

    STDMETHODIMP GetUINT32(REFGUID guidKey, UINT32* punValue)
    {
        RETURN_HR_IF(E_INVALIDARG, !punValue);
        *punValue = 0;
        assert(_attributes);
        auto hr = _attributes->GetUINT32(guidKey, punValue);
        return hr;
    }

    STDMETHODIMP GetUINT64(REFGUID guidKey, UINT64* punValue)
    {
        RETURN_HR_IF(E_INVALIDARG, !punValue);
        *punValue = 0;
        assert(_attributes);
        auto hr = _attributes->GetUINT64(guidKey, punValue);
        return hr;
    }

    STDMETHODIMP GetDouble(REFGUID guidKey, double* pfValue)
    {
        RETURN_HR_IF(E_INVALIDARG, !pfValue);
        *pfValue = 0;
        assert(_attributes);
        auto hr = _attributes->GetDouble(guidKey, pfValue);
        return hr;
    }

    STDMETHODIMP GetGUID(REFGUID guidKey, GUID* pguidValue)
    {
        RETURN_HR_IF(E_INVALIDARG, !pguidValue);
        ZeroMemory(pguidValue, 16);
        assert(_attributes);
        auto hr = _attributes->GetGUID(guidKey, pguidValue);
        return hr;
    }

    STDMETHODIMP GetStringLength(REFGUID guidKey, UINT32* pcchLength)
    {
        RETURN_HR_IF(E_INVALIDARG, !pcchLength);
        *pcchLength = 0;
        assert(_attributes);
        auto hr = _attributes->GetStringLength(guidKey, pcchLength);
        return hr;
    }

    STDMETHODIMP GetString(REFGUID guidKey, LPWSTR pwszValue, UINT32 cchBufSize, UINT32* pcchLength)
    {
        assert(_attributes);
        return _attributes->GetString(guidKey, pwszValue, cchBufSize, pcchLength);
    }

    STDMETHODIMP GetAllocatedString(REFGUID guidKey, LPWSTR* ppwszValue, UINT32* pcchLength)
    {
        RETURN_HR_IF(E_INVALIDARG, !ppwszValue || !pcchLength);
        *ppwszValue = 0;
        *pcchLength = 0;
        assert(_attributes);
        auto hr = _attributes->GetAllocatedString(guidKey, ppwszValue, pcchLength);
        return hr;
    }

    STDMETHODIMP GetBlobSize(REFGUID guidKey, UINT32* pcbBlobSize)
    {
        RETURN_HR_IF(E_INVALIDARG, !pcbBlobSize);
        assert(_attributes);
        return _attributes->GetBlobSize(guidKey, pcbBlobSize);
    }

    STDMETHODIMP GetBlob(REFGUID guidKey, UINT8* pBuf, UINT32 cbBufSize, UINT32* pcbBlobSize)
    {
        assert(_attributes);
        return _attributes->GetBlob(guidKey, pBuf, cbBufSize, pcbBlobSize);
    }

    STDMETHODIMP GetAllocatedBlob(REFGUID guidKey, UINT8** ppBuf, UINT32* pcbSize)
    {
        RETURN_HR_IF(E_INVALIDARG, !ppBuf || !pcbSize);
        assert(_attributes);
        return _attributes->GetAllocatedBlob(guidKey, ppBuf, pcbSize);
    }

    STDMETHODIMP GetUnknown(REFGUID guidKey, REFIID riid, LPVOID* ppv)
    {
        RETURN_HR_IF(E_INVALIDARG, !ppv);
        assert(_attributes);
        auto hr = _attributes->GetUnknown(guidKey, riid, ppv);
        return hr;
    }

    STDMETHODIMP SetItem(REFGUID guidKey, REFPROPVARIANT value)
    {
        assert(_attributes);
        return _attributes->SetItem(guidKey, value);
    }

    STDMETHODIMP DeleteItem(REFGUID guidKey)
    {
        assert(_attributes);
        return _attributes->DeleteItem(guidKey);
    }

    STDMETHODIMP DeleteAllItems()
    {
        assert(_attributes);
        return _attributes->DeleteAllItems();
    }

    STDMETHODIMP SetUINT32(REFGUID guidKey, UINT32 value)
    {
        assert(_attributes);
        return _attributes->SetUINT32(guidKey, value);
    }

    STDMETHODIMP SetUINT64(REFGUID guidKey, UINT64 value)
    {
        assert(_attributes);
        return _attributes->SetUINT64(guidKey, value);
    }

    STDMETHODIMP SetDouble(REFGUID guidKey, double value)
    {
        assert(_attributes);
        return _attributes->SetDouble(guidKey, value);
    }

    STDMETHODIMP SetGUID(REFGUID guidKey, REFGUID value)
    {
        assert(_attributes);
        return _attributes->SetGUID(guidKey, value);
    }

    STDMETHODIMP SetString(REFGUID guidKey, LPCWSTR value)
    {
        assert(_attributes);
        return _attributes->SetString(guidKey, value);
    }

    STDMETHODIMP SetBlob(REFGUID guidKey, const UINT8* pBuf, UINT32 cbBufSize)
    {
        assert(_attributes);
        return _attributes->SetBlob(guidKey, pBuf, cbBufSize);
    }

    STDMETHODIMP SetUnknown(REFGUID guidKey, IUnknown* value)
    {
        assert(_attributes);
        return _attributes->SetUnknown(guidKey, value);
    }

    STDMETHODIMP LockStore()
    {
        assert(_attributes);
        return _attributes->LockStore();
    }

    STDMETHODIMP UnlockStore()
    {
        assert(_attributes);
        return _attributes->UnlockStore();
    }

    STDMETHODIMP GetCount(UINT32* pcItems)
    {
        RETURN_HR_IF(E_INVALIDARG, !pcItems);
        assert(_attributes);
        auto hr = _attributes->GetCount(pcItems);
        return hr;
    }

    STDMETHODIMP GetItemByIndex(UINT32 unIndex, GUID* pguidKey, PROPVARIANT* pValue)
    {
        assert(_attributes);
        return _attributes->GetItemByIndex(unIndex, pguidKey, pValue);
    }

    STDMETHODIMP CopyAllItems(IMFAttributes* pDest)
    {
        RETURN_HR_IF(E_INVALIDARG, !pDest);
        assert(_attributes);
        return _attributes->CopyAllItems(pDest);
    }

};
