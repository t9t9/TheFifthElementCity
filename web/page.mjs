// Pure worker / synchronous fallback. Each page covers one 16-storey elevation.
export function makePage({ox,oz,nx,nz,seed,bays,sx,sy,span,brick,first,floors,c,bridges,lod}){
    const {round,abs,min}=Math
    const bottom=first,top=min(first+15,floors-1)
    const pieces=[],fixtures=[]
    function slab(u,y,d,w,h,t,col,kind=0){pieces.push(u,y,d,w,h,t,col,kind)}
    function fitting(type,v,u,y,x=1,a=1,z=1){fixtures.push(type,v,u,y,x,a,z)}
    if(lod>0)for(let j=bottom;j<=top;j++){
        const y=j*sy
            for(let i=0;i<bays;i++){
                const u=(i+.534)*sx-span,cy=y+(brick?.44:.38)*sy
                const width=sx*.704,height=sy*.684
                slab(u,cy-height*.5-.08,.14,width+.35,.16,.57,c)
                slab(u,cy+height*.5,.07,width+.3,.14,.24,0x403633,18)
                slab(u,cy,.054,.055,height,.095,0x463b32,2)
                slab(u,cy+sy*.078,.054,width,.066,.095,0x463b32,2)
                for(let s of [-1,1])slab(u+s*(width*.5+.045),cy,.063,.1,height,.2,0x433b36,2)
            }

    }
        // One four-storey service module per occupied zone; bays align even on
        // towers with different floor heights. Keep away from skybridge landings.
        const bay=i=>sx*(round(bays*.5)+i)-span
        const flip=seed%2?1:-1
        const stage=sy/4.28
        for(let j=bottom-bottom%4;j<=top;j+=4){
            const y=j*sy,k=j/4,mask=(seed+7*k)%11
            const open=(u,margin)=>!(nx&&abs(ox)<24&&bridges.some(b=>abs(b.z-oz+nx*u)<margin+3&&abs(b.y-y-8)<15))
            const stairs=bay(-flip*4),duct=bay(flip*6),center=bay(flip)
            if((seed%3!==0||k%5<3)&&open(stairs,4))fitting(0,seed%3,stairs,y,sx/3.7,stage)
            if(open(duct,2))fitting(2,(seed+1)%3,duct,y,1,stage)
            if(mask===1||mask===7){
                if(open(center,5))fitting(6,(k+seed)%3,center,y+sy*2,.83,.79)
            }else if(mask%3===0){
                fitting(3,(k+seed)%3,center,y+sy)
                fitting(4,(k+1)%3,center,y+sy*3)
            }else if(mask%3===2){
                fitting(1,k%3,center,y,sx/3.7,stage)
            }else if(open(center,5)){
                fitting(5,k%3,center,y+sy*1.8)
            }
            if((seed+k)%4===0)fitting(7,(seed+k)%3,bay(flip*4),y+sy*2)
            if((seed+k)%3!==1)fitting(8,(seed+k)%3,bay(-flip*7),y+sy*1.1)
        }

    return {pieces:new Float32Array(pieces),fixtures:new Float32Array(fixtures)}
}
