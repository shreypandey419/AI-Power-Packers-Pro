import User from "../models/User.js";
import cloudinary from "../config/cloudinary.js";
import streamifier from "streamifier";

export const uploadImage = async (req, res) => {

  try {

    if (!req.file) {
      return res.status(400).json({
        success:false,
        message:"No image selected"
      });
    }

    const upload = () =>
      new Promise((resolve,reject)=>{

        const stream =
          cloudinary.uploader.upload_stream(

            {
              folder:"packerspro/profile"
            },

            (err,result)=>{

              if(err) reject(err);
              else resolve(result);

            }

          );

        streamifier
          .createReadStream(req.file.buffer)
          .pipe(stream);

      });

    const result = await upload();

    const user = await User.findByIdAndUpdate(

      req.user.id,

      {
        profileImage: result.secure_url
      },

      {
        new:true
      }

    );

    res.json({

      success:true,
      image:result.secure_url,
      user

    });

  }

  catch {
  console.error("Image upload failed.");

  res.status(500).json({
    success: false,
    message: "Image upload failed.",
  });
}

};