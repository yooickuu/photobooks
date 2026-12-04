import { defineConfig } from '@playwright/test';
export default defineConfig({testDir:'e2e',timeout:90000,fullyParallel:false,use:{baseURL:'http://127.0.0.1:5173',channel:'chrome',headless:true,hasTouch:true},webServer:{command:'npm run dev -- --port 5173',url:'http://127.0.0.1:5173',reuseExistingServer:true},reporter:'list'});
