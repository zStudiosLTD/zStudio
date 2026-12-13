import { app } from "electron";
import { DebugUtils } from "../DebugUtils";
import { ZStudioParams } from "../Interfaces";
import { ManagedPolicy } from "./ManagedPolicy";

export enum VersionStatus {
    VALID = 0,
    CLIENT_OFFLINE = 1,
    APP_DOWN = 2,
    VERSION_BLOCKED = 3
}

export interface ServerConfig {
    appAvailiable: boolean;
    blockedVersions: string[];
    zStudioParams: ZStudioParams;
}


export class ServerValidator {

    static serverConfig: ZStudioParams | null = null;
    static async validateServer(): Promise<VersionStatus> {
        // Enterprise policy without cloud: don't contact zstudiosltd.com at all.
        if (!ManagedPolicy.cloudAllowed()) return VersionStatus.VALID;
        /*
        return new Promise<VersionStatus>(async (resolve) => {
            resolve(VersionStatus.APP_DOWN);
        });
    
        */
        let url: string = "https://zstudiosltd.com/config.json?rnd=" + Math.random();
        let version = app.getVersion();
        let isPackaged = app.isPackaged;
        DebugUtils.log(version, isPackaged);

        let res = VersionStatus.VALID;

        //get the config file from the server
        try {
            const response = await fetch(url);
            if (!response.ok) {
                res = VersionStatus.CLIENT_OFFLINE;
                return res;
            }
            const config: ServerConfig = await response.json();
            DebugUtils.log("Config from server:", config);
            if (isPackaged) {
                if (!config.appAvailiable) {
                    res = VersionStatus.APP_DOWN;

                }
                else {
                    let blockedVersions = config.blockedVersions;
                    if (blockedVersions && blockedVersions.includes(version)) {
                        res = VersionStatus.VERSION_BLOCKED;
                    }
                }
            }
            this.serverConfig = config.zStudioParams as ZStudioParams;

        } catch (error) {
            DebugUtils.log("Error fetching config from server:", error);
        }

        return res;
        


    }
}