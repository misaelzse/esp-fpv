// SPDX-License-Identifier: GPL-3.0-only
// Baseline sequential JPEG, 4:2:2. Encode the receiver's luma samples
// before RGB conversion. Each coarse 16x8 colour region needs two DC terms.
#include "frame_jpeg.h"

// Sparse table. Frequent low-frequency runs get short codes, all other
// supported AC symbols share the same length. No all-ones code is used.
// Entries are (canonical code << 4) | bit count.
static const uint8_t counts[16]={0,2,2,1,3,3,0,0,0,0,0,119};
static const uint8_t symbols[]={
    0,1,2,3,17,4,33,18,240,5,49,6,7,8,
    19,20,21,22,23,24,34,35,36,37,38,39,40,50,
    51,52,53,54,55,56,65,66,67,68,69,70,71,72,
    81,82,83,84,85,86,87,88,97,98,99,100,101,102,
    103,104,113,114,115,116,117,118,119,120,129,130,131,132,
    133,134,135,136,145,146,147,148,149,150,151,152,161,162,
    163,164,165,166,167,168,177,178,179,180,181,182,183,184,
    193,194,195,196,197,198,199,200,209,210,211,212,213,214,
    215,216,225,226,227,228,229,230,231,232,241,242,243,244,
    245,246,247,248,
};
static const uint16_t huff[256]={
    [0x0]=2,[0x1]=18,[0x2]=67,[0x3]=83,[0x11]=196,[0x4]=421,
    [0x21]=437,[0x12]=453,[0xf0]=934,[0x5]=950,[0x31]=966,[0x6]=62476,
    [0x7]=62492,[0x8]=62508,[0x13]=62524,[0x14]=62540,[0x15]=62556,[0x16]=62572,
    [0x17]=62588,[0x18]=62604,[0x22]=62620,[0x23]=62636,[0x24]=62652,[0x25]=62668,
    [0x26]=62684,[0x27]=62700,[0x28]=62716,[0x32]=62732,[0x33]=62748,[0x34]=62764,
    [0x35]=62780,[0x36]=62796,[0x37]=62812,[0x38]=62828,[0x41]=62844,[0x42]=62860,
    [0x43]=62876,[0x44]=62892,[0x45]=62908,[0x46]=62924,[0x47]=62940,[0x48]=62956,
    [0x51]=62972,[0x52]=62988,[0x53]=63004,[0x54]=63020,[0x55]=63036,[0x56]=63052,
    [0x57]=63068,[0x58]=63084,[0x61]=63100,[0x62]=63116,[0x63]=63132,[0x64]=63148,
    [0x65]=63164,[0x66]=63180,[0x67]=63196,[0x68]=63212,[0x71]=63228,[0x72]=63244,
    [0x73]=63260,[0x74]=63276,[0x75]=63292,[0x76]=63308,[0x77]=63324,[0x78]=63340,
    [0x81]=63356,[0x82]=63372,[0x83]=63388,[0x84]=63404,[0x85]=63420,[0x86]=63436,
    [0x87]=63452,[0x88]=63468,[0x91]=63484,[0x92]=63500,[0x93]=63516,[0x94]=63532,
    [0x95]=63548,[0x96]=63564,[0x97]=63580,[0x98]=63596,[0xa1]=63612,[0xa2]=63628,
    [0xa3]=63644,[0xa4]=63660,[0xa5]=63676,[0xa6]=63692,[0xa7]=63708,[0xa8]=63724,
    [0xb1]=63740,[0xb2]=63756,[0xb3]=63772,[0xb4]=63788,[0xb5]=63804,[0xb6]=63820,
    [0xb7]=63836,[0xb8]=63852,[0xc1]=63868,[0xc2]=63884,[0xc3]=63900,[0xc4]=63916,
    [0xc5]=63932,[0xc6]=63948,[0xc7]=63964,[0xc8]=63980,[0xd1]=63996,[0xd2]=64012,
    [0xd3]=64028,[0xd4]=64044,[0xd5]=64060,[0xd6]=64076,[0xd7]=64092,[0xd8]=64108,
    [0xe1]=64124,[0xe2]=64140,[0xe3]=64156,[0xe4]=64172,[0xe5]=64188,[0xe6]=64204,
    [0xe7]=64220,[0xe8]=64236,[0xf1]=64252,[0xf2]=64268,[0xf3]=64284,[0xf4]=64300,
    [0xf5]=64316,[0xf6]=64332,[0xf7]=64348,[0xf8]=64364,
};

static inline void put(jpeg_t *j,uint8_t byte)
{
    if(j->used>=AVI_MAX_FRAME){j->failed=true;return;}
    j->page[j->used>>9][j->used&511]=byte;
    j->used++;
}

static inline void bits(jpeg_t *j,unsigned value,unsigned len)
{
    j->bits=(j->bits<<len)|value;
    j->count+=len;
    while(j->count>=8){
        j->count-=8;
        uint8_t v=j->bits>>j->count;
        put(j,v);
        if(v==255)put(j,0);
    }
}

static inline void coefficient(jpeg_t *j,int v,int zeros)
{
    unsigned a=v<0?-v:v;
    unsigned n=a?32-__builtin_clz(a):0;
    // Combine the prefix and magnitude before flushing. With at most 7
    // pending bits, 12 prefix bits and 8 AC bits fit in a 32-bit word.
    unsigned h=zeros<0?(n<<4)|4:huff[zeros*16+n];
    unsigned magnitude=(unsigned)(v<0?v-1:v)&((1u<<n)-1);
    bits(j,((h>>4)<<n)|magnitude,(h&15)+n);
}

static inline void dc(jpeg_t *j,unsigned i,int d)
{
    coefficient(j,d-j->dc[i],-1);j->dc[i]=d;
}

static const uint8_t order[64]={
    0,1,8,16,9,2,3,10,17,24,32,25,18,11,4,5,12,19,26,33,40,48,41,34,27,20,13,6,
    7,14,21,28,35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,58,59,52,45,38,
    31,39,46,53,60,61,54,47,55,62,63
};
// Exclusive zigzag limits for quantization steps 8, 16, 32 and 64.
static const uint8_t band_end[4]={8,20,36,64};

// Two scaled, separable 8-point transforms. Coefficients approximate
// 128 times the orthonormal basis. The first pass drops one guard bit.
static inline void dct(const int16_t *x,int *y)
{
    int a=x[0]+x[7],b=x[1]+x[6],c=x[2]+x[5],d=x[3]+x[4];
    int e=x[0]-x[7],f=x[1]-x[6],g=x[2]-x[5],h=x[3]-x[4];
    y[0]=45*((a+d)+(b+c));
    y[2]=59*(a-d)+24*(b-c);
    y[4]=45*((a+d)-(b+c));
    y[6]=24*(a-d)-59*(b-c);
    y[1]=63*e+53*f+36*g+12*h;
    y[3]=53*e-12*f-63*g-36*h;
    y[5]=36*e-63*f+12*g+53*h;
    y[7]=12*e-36*f+53*g-63*h;
}

static void luma(jpeg_t *j,const uint8_t *gray,unsigned start,unsigned end)
{
    // The largest first-pass result after the shift is 45*8*128/2.
    int16_t x[8],m[64];
    int y[8],z[64];
    // Constant offsets let the compiler hoist the sample positions out
    // of the row loop and keep both 8-point transposes in registers.
    for(unsigned i=0;i<8;i++){
        #pragma GCC unroll 8
        for(unsigned k=0;k<8;k++)x[k]=gray[(2*(start+k)+1)*15/28];
        dct(x,y);
        y[0]-=45*8*128; // The level shift affects only DC.
        #pragma GCC unroll 8
        for(unsigned k=0;k<8;k++)m[k*8+i]=y[k]>>1;
        gray+=240;
    }
    for(unsigned k=0;k<8;k++){
        dct(m+k*8,y);
        #pragma GCC unroll 8
        for(unsigned i=0;i<8;i++)z[i*8+k]=y[i];
    }
    dc(j,0,(z[0]+32768)>>16);
    unsigned zeros=0,i=1;
    for(unsigned band=0;band<4;band++){
        unsigned r=16+band;
        int round=1<<(r-1);
        for(;i<band_end[band];i++){
            int v=(z[order[i]]+round)>>r;
            if(!v){zeros++;continue;}
            if(j->used+8>end){j->clipped++;goto eob;}
            while(zeros>=16){coefficient(j,0,15);zeros-=16;}
            coefficient(j,v,zeros);
            zeros=0;
            if(i==63)return;
        }
    }
eob:
    bits(j,0,2);
}

static void sequence(jpeg_t *j,const uint8_t *p,unsigned n)
{
    while(n--)put(j,*p++);
}

void jpeg_begin(jpeg_t *j)
{
    j->used=8;j->count=j->bits=j->rows=j->clipped=0;j->failed=false;
    memset(j->dc,0,sizeof j->dc);
    // SOI, AVI1 application marker, one quantizer shared by Y, Cb and Cr.
    const uint8_t intro[]={255,216,255,224,0,16,'A','V','I','1',0,0,0,0,0,0,0,0,0,0,255,219,0,67,0};
    sequence(j,intro,sizeof intro);
    for(unsigned band=0,k=0;band<4;band++)
        for(;k<band_end[band];k++)put(j,8u<<band);
    const uint8_t frame[]={255,192,0,17,8,0,AVI_H,0,AVI_W,3,1,0x21,0,2,0x11,0,3,0x11,0,
        255,196,0,2+17+12+17+sizeof(symbols),0};
    sequence(j,frame,sizeof frame);
    for(unsigned k=1;k<=16;k++)put(j,k==4?12:0);
    for(unsigned k=0;k<12;k++)put(j,k);
    put(j,16);
    sequence(j,counts,16);
    sequence(j,symbols,sizeof symbols);
    const uint8_t scan[]={255,218,0,12,3,1,0,2,0,3,0,0,63,0};
    sequence(j,scan,sizeof scan);
}

void jpeg_strip(jpeg_t *j,const uint8_t *gray,const uint8_t *tint,unsigned color)
{
    if(j->rows>=AVI_H||!gray||(!tint&&color)){j->failed=true;return;}
    for(unsigned x=0;x<AVI_W;x+=16){
        // Pace high frequencies across the picture under heavy RF noise.
        // Leave the DC term, colour and EOB for every block.
        unsigned group=(j->rows/8)*14+x/16;
        unsigned quota=320+(group+1)*(AVI_MAX_FRAME-384)/(14*21);
        luma(j,gray,x,quota-8);
        luma(j,gray,x+8,quota-4);
        int cb=0,cr=0;
        if(color){
            unsigned l=(x+4)*40/AVI_W,r=(x+12)*40/AVI_W;
            for(unsigned i=0;i<2;i++){
                if(!(color&(1u<<i)))continue;
                uint8_t a=tint[40*i+l],b=tint[40*i+r];
                cb+=4*((a>>4)+(b>>4)-16);
                cr+=4*((a&15)+(b&15)-16);
            }
        }
        dc(j,1,cb);bits(j,0,2);
        dc(j,2,cr);bits(j,0,2);
    }
    j->rows+=8;
}

unsigned jpeg_end(jpeg_t *j)
{
    if(j->rows!=AVI_H||j->failed)return 0;
    if(j->count)bits(j,255u>>j->count,8-j->count);
    unsigned length=(j->used+2+511)&~511u;
    if(length>AVI_MAX_FRAME)return 0;
    // JPEG permits FF fill bytes before a marker. This allows sector
    // writes and a one-byte-per-frame AVI index with no second file.
    while(j->used<length-1)put(j,255);
    put(j,217);
    memcpy(j->page[0],"00dc",4);
    le32(j->page[0]+4,length-8);
    return length;
}
