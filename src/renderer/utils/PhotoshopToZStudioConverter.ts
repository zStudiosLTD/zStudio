import { dialog } from "electron";
import { ResolutionData, TemplateData, InstanceData, PhotoshopSceneData, SceneData, SpriteData } from "../../Interfaces";
import { Bone, PhotoshopSpineJson } from "../../types/PhotoshopSpineData";

export class PhotoshopToZStudioConverter {

    public static convert(photoshopData: PhotoshopSceneData): SceneData {
        const portraitJson: PhotoshopSpineJson | null = photoshopData.portraitJson;
        if (!portraitJson) {
            throw new Error("Invalid PhotoshopSceneData: Missing PhotoshopSpineJson");
        }
        this.turnSlotsIntoBones(portraitJson);
        this.addDimentionsToBones(portraitJson);
        const landscapeJson: PhotoshopSpineJson | null = photoshopData.landscapeJson;
        if (!landscapeJson) {
            throw new Error("Invalid PhotoshopSceneData: Missing Landscape PhotoshopSpineJson");
        }
        this.turnSlotsIntoBones(landscapeJson);
        this.addDimentionsToBones(landscapeJson);

        const templates = this.populateTemplates(portraitJson, landscapeJson);
        delete templates["Root"]; // Remove root template if it exists
        const sceneData: SceneData = {
            fps: 60,
            resolution: { x: 1920, y: 1080 } as ResolutionData, // Match placements.json resolution
            cuePoints: {},
            animTracks: {},
            stage: this.populateStage(portraitJson, landscapeJson),
            templates: templates,
            fonts: [],
            atlas: false,
        };

        return sceneData;
    }

    private static turnSlotsIntoBones(dataJson: PhotoshopSpineJson): void {
        const slots = dataJson.slots;
        if (!slots) {
            return;
        }

        for (const slot of slots) {
            const boneName = slot.name;
            const existingBone = dataJson.bones.find(b => b.name.toLocaleLowerCase() === boneName.toLocaleLowerCase());
            if (!existingBone) {
                let data = this.findAttachmentData(dataJson, boneName);
                dataJson.bones.push({
                    name: boneName,
                    parent: slot.bone,
                    x: data?.x || 0,
                    y: (data?.y || 0),
                    rotation: 0,
                    scaleX: 1,
                    scaleY: 1
                } as Bone);
            }
        }
    }

    private static findAttachmentData(dataJson: PhotoshopSpineJson, boneName: string): { width?: number; height?: number; x?: number; y?: number } | undefined {
        const skins = dataJson.skins;
        const defaultSkin = skins["default"];
        if (!defaultSkin) {
            return;
        }

        const attachments = defaultSkin[boneName];
        for (const attachmentName in attachments) {
            const attachment = attachments[attachmentName];
            return attachment;
        }
    }

    private static addDimentionsToBones(dataJson: PhotoshopSpineJson): void {
        const skins = dataJson.skins;
        const defaultSkin = skins["default"];
        if (!defaultSkin) {
            return;
        }

        for (const slotName in defaultSkin) {
            const attachments = defaultSkin[slotName];
            for (const attachmentName in attachments) {
                const attachment = attachments[attachmentName];
                if (attachment.width !== undefined && attachment.height !== undefined) {
                    const bone = dataJson.bones.find(b => b.name.toLocaleLowerCase() === slotName.toLocaleLowerCase());
                    if (bone) {
                        bone.width = attachment.width;
                        bone.height = attachment.height;
                    }
                }
            }
        }
    }

    private static populateStage(portraitJson: PhotoshopSpineJson, landscapeJson: PhotoshopSpineJson): any {
        const stage = {
            type: "Container",
            name: "stage",
            children: []
        } as TemplateData;

        // Iterate over bones and slots to populate stage children
        const bones = portraitJson.bones;
        if (bones.length === 0) {
            dialog.showMessageBox({
                type: 'error',
                message: 'No bones found in the Spine JSON. Please ensure that the Photoshop export includes bones.'
            });
            return stage;
        }
        if (bones.length == 1 && bones[0].name === "root") {
            dialog.showMessageBox({
                type: 'error',
                message: 'Only root bone found in the Spine JSON. Please ensure that the Photoshop export includes bones and slots.'
            });
            return stage;
        }
        const slots = portraitJson.slots;

        for (const bone of bones) {
            if (bone.parent === "root") {
                let nameCapitalized = bone.name.charAt(0).toUpperCase() + bone.name.slice(1);
                const orientationPortraitData = this.createTransform(bone);
                let lb = landscapeJson.bones.find(b => b.name.toLocaleLowerCase() === bone.name.toLocaleLowerCase());
                const orientationLandscapeData = this.createTransform(lb!);
                const child = {
                    type: "asset",
                    name: nameCapitalized,
                    template: true,
                    guide: false,
                    instanceName: bone.name.toLowerCase(),
                    filters: {},
                    portrait: orientationPortraitData,
                    landscape: orientationLandscapeData
                } as InstanceData;
                stage.children.push(child);
            }

        }

        return stage;
    }

    private static populateTemplates(portraitJson: PhotoshopSpineJson, landscapeJson: PhotoshopSpineJson): Record<string, TemplateData> {
        const templates: Record<string, TemplateData> = {};

        // Populate templates from bones
        for (const bone of portraitJson.bones) {
            if (bone.name === "root") {
                //continue;
            }
            let nameCapitalized = bone.name.charAt(0).toUpperCase() + bone.name.slice(1);
            if (!templates[nameCapitalized]) {
                templates[nameCapitalized] = {
                    type: "asset",
                    name: nameCapitalized,
                    children: []
                };
            }
        }

        // Populate children for each template from slots
        for (const slot of portraitJson.slots!) {
            let parentNameCapitalized = slot.bone.charAt(0).toUpperCase() + slot.bone.slice(1);
            const parentTemplate = templates[parentNameCapitalized];
            let nameCapitalized = slot.name.charAt(0).toUpperCase() + slot.name.slice(1);
            if (!templates[nameCapitalized]) {
                templates[nameCapitalized] = {
                    type: "asset",
                    name: nameCapitalized,
                    children: []
                };
            }
            if (parentTemplate) {
                let pb = portraitJson.bones.find(b => b.name.toLocaleLowerCase() === slot.name.toLocaleLowerCase());
                let lb = landscapeJson.bones.find(b => b.name.toLocaleLowerCase() === slot.name.toLocaleLowerCase());
                const portraitData = this.createTransform(pb!);
                const landscapeData = this.createTransform(lb!);
                if (!parentTemplate.children.find(child => child.name.toLocaleLowerCase() === nameCapitalized.toLocaleLowerCase())) {
                    const child = {
                        type: "asset",
                        name: nameCapitalized,
                        template: true,
                        guide: false,
                        instanceName: slot.name.toLowerCase(),
                        filters: {},
                        portrait: portraitData,
                        landscape: landscapeData
                    } as InstanceData;
                    parentTemplate.children.push(child);
                }


                if (slot.attachment) {
                    templates[nameCapitalized] = {
                        type: "asset",
                        name: nameCapitalized,
                        children: [
                            {
                                type: "img",
                                name: nameCapitalized + "_IMG",
                                x: 0,
                                y: 0,
                                pivotX: 0,
                                pivotY: 0,
                                filePath: "images/" + slot.name + ".png",
                                filters: {}
                            } as SpriteData
                        ]
                    } as TemplateData;
                }

                //templates
            }
        }

        for (const bone of portraitJson.bones) {
            if (bone.name !== "root") {
                let parentBoneName = bone.parent!;
                if (parentBoneName === "root") {
                    continue;
                }
                let parent_nameCapitalized = parentBoneName.charAt(0).toUpperCase() + parentBoneName.slice(1);
                let parentTemplate = templates[parent_nameCapitalized];

                let children = parentTemplate.children;
                let alreadyExists = children.find(child => child.name.toLocaleLowerCase() === bone.name.toLowerCase());
                if (alreadyExists) {
                    continue;
                }
                let boneNameCapitalized = bone.name.charAt(0).toUpperCase() + bone.name.slice(1);
                const landscapeData = this.createTransform(landscapeJson.bones.find(b => b.name === bone.name)!);
                const portraitData = this.createTransform(bone);
                children.push({
                    type: "asset",
                    name: boneNameCapitalized,
                    template: true,
                    guide: false,
                    instanceName: bone.name.toLowerCase(),
                    filters: {},
                    portrait: portraitData,
                    landscape: landscapeData
                } as InstanceData);
                continue;

            }
        }

        return templates;
    }

    private static createTransform(data: Bone): any {
        return {
            x: (data.x || 0),
            y: (data.y || 0) * -1,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            alpha: 1,
            pivotX: data.width ? data.width / 2 : 0,
            pivotY: data.height ? data.height / 2 : 0,
            visible: true,
            isAnchored: false,
            anchorLocalPercentage: { x: 0, y: 0 }
        };
    }
}