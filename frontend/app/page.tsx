"use client"
import dynamic from "next/dynamic"
import {useEffect} from "react"
const Kitchen=dynamic(()=>import("../src/main"),{ssr:false})
export default function Page(){
useEffect(()=>{if(process.env.NODE_ENV==="production"&&"serviceWorker" in navigator)void navigator.serviceWorker.register("/sw.js")},[])
return <Kitchen/>}
