#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <rubberband/rubberband-c.h>
int main(int argc, char **argv) {
    if (argc != 4) return 2;
    FILE *map=fopen(argv[1],"r"), *input=fopen(argv[2],"rb"), *output=fopen(argv[3],"wb");
    if (!map || !input || !output) return 3;
    unsigned source[256], target[256], count=0;
    while (count<256 && fscanf(map,"%u %u", &source[count], &target[count])==2) ++count;
    fseek(input,0,SEEK_END); unsigned n=ftell(input)/sizeof(float); rewind(input);
    float *samples=calloc(n,sizeof(float)); if (fread(samples,sizeof(float),n,input)!=n) return 4;
    unsigned total=target[count-1], chunk=1024;
    RubberBandState state=rubberband_new(44100,1,RubberBandOptionThreadingNever|RubberBandOptionFormantPreserved|RubberBandOptionPitchHighQuality|RubberBandOptionStretchPrecise,(double)total/n,1.0);
    rubberband_set_expected_input_duration(state,n);
    rubberband_set_max_process_size(state,chunk);
    rubberband_set_key_frame_map(state,count,source,target);
    for(unsigned t=0;t<n;t+=chunk){
        unsigned len=n-t<chunk?n-t:chunk;
        const float *buf=&samples[t];
        rubberband_study(state,&buf,len,t+len==n);
    }
    float *buffer=calloc(262144,sizeof(float));
    for(unsigned t=0;t<n;t+=chunk){
        unsigned len=n-t<chunk?n-t:chunk; const float *buf=&samples[t];
        rubberband_process(state,&buf,len,t+len==n);
        int available=rubberband_available(state);
        if(available>0){ unsigned got=rubberband_retrieve(state,&buffer,available);fwrite(buffer,sizeof(float),got,output);}
    }
    rubberband_delete(state); fclose(output);
    return 0;
}
