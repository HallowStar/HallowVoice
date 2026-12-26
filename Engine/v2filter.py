"""Lightly attenuate rumble and steady noise without moving the pitch or the timing."""
import numpy as np
from scipy import signal
from scipy.ndimage import gaussian_filter, maximum_filter1d, gaussian_filter1d

def polish(w):
    y=np.asarray(w,dtype=np.float64)
    y=signal.sosfiltfilt(signal.butter(2,105,fs=24000,btype='highpass',output='sos'),y)
    y=y/max(1e-6,np.max(abs(y)))
    _,_,S=signal.stft(y,24000,nperseg=768,noverlap=576)
    energy=(abs(S)**2).sum(axis=0)
    valid=energy>1e-6*np.max(energy)
    if valid.sum()<10:return y
    floor=np.percentile(energy[valid],16)
    bed=np.median(abs(S[:,valid&(energy<=floor)])**2,axis=1)
    reduction=np.clip(1-2.1*bed[:,None]/(abs(S)**2+1e-12),.085,1)**.5
    S*=gaussian_filter(reduction,(1.,1.5))
    levels=np.sqrt(maximum_filter1d(energy,8)/np.max(energy))
    envelope=np.interp(levels,[0,.02,.045,.105,1],[.07,.19,.6,1,1])
    S*=gaussian_filter1d(envelope,2)[None,:]
    return signal.istft(S,24000,nperseg=768,noverlap=576)[1][:len(y)]
